package com.narvar;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Scanner;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.function.Consumer;

public class Main {
    private static final int UI_PORT = 8090;
    private static final String UI_HOST = "localhost:" + UI_PORT;
    private final StringBuilder output = new StringBuilder();
    private byte[] outputSnapshot;
    private BlockingQueue<String> input;

    public static void main(String[] args) throws IOException {
        if (args.length > 0 && args[0].equals("--cli")) {
            Scanner scanner = new Scanner(System.in);
            System.exit(runDownload(scanner::nextLine, System.out::println, false));
        }
        Main ui = new Main();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", UI_PORT), 0);
        server.createContext("/", ui::handle);
        server.start();

        System.out.println("Open http://" + UI_HOST + "/");
    }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            if (!UI_HOST.equalsIgnoreCase(exchange.getRequestHeaders().getFirst("Host"))) {
                reply(exchange, 403, "text/plain", "Open http://" + UI_HOST + "/");
                return;
            }
            String route = exchange.getRequestURI().getPath().substring(1);
            String method = exchange.getRequestMethod();
            if (method.equals("GET")) {
                switch (route) {
                    case "" -> asset(exchange, "index.html", "text/html");
                    case "styles.css" -> asset(exchange, route, "text/css");
                    case "downloader.js" -> asset(exchange, route, "text/javascript");
                    case "output" -> reply(exchange, 200, "text/plain", outputBytes());
                    default -> reply(exchange, 404, "text/plain", "Not found");
                }
            } else if (method.equals("POST") && route.equals("input")) {
                if (!"1".equals(exchange.getRequestHeaders().getFirst("X-Downloader-UI"))) {
                    reply(exchange, 403, "text/plain", "Submit input from the local page.");
                    return;
                }
                submit(exchange);
            } else {
                reply(exchange, 404, "text/plain", "Not found");
            }
        }
    }

    private void submit(HttpExchange exchange) throws IOException {
        byte[] bytes = exchange.getRequestBody().readNBytes(8193);
        String line = new String(bytes, StandardCharsets.UTF_8);
        if (bytes.length > 8192 || line.isBlank() || line.contains("\r") || line.contains("\n")) {
            reply(exchange, 400, "text/plain", "Enter a single line of text.");
            return;
        }

        if (enqueueInput(line)) {
            reply(exchange, 204, "text/plain", "");
        } else {
            reply(exchange, 409, "text/plain", "An input is already waiting to be read.");
        }
    }

    private synchronized boolean enqueueInput(String line) {
        if (input == null) {
            BlockingQueue<String> sessionInput = new ArrayBlockingQueue<>(1);
            input = sessionInput;
            output.setLength(0);
            outputSnapshot = null;
            Thread.ofVirtual().start(() -> runSession(sessionInput));
        }
        return input.offer(line);
    }

    private void runSession(BlockingQueue<String> sessionInput) {
        int exitCode = runDownload(sessionInput::take, this::appendOutput, true);
        synchronized (this) {
            appendOutput("Java CLI exited (code " + exitCode + ").");
            input = null;
        }
    }

    private synchronized void appendOutput(String line) {
        System.out.println(line);
        output.append(line).append('\n');
        outputSnapshot = null;
    }

    private synchronized byte[] outputBytes() {
        if (outputSnapshot == null) {
            outputSnapshot = output.toString().getBytes(StandardCharsets.UTF_8);
        }
        return outputSnapshot;
    }


    private static void asset(HttpExchange exchange, String name, String contentType) throws IOException {
        try (InputStream resource = Main.class.getResourceAsStream("/static/" + name)) {
            if (resource == null) {
                reply(exchange, 404, "text/plain", "Not found");
                return;
            }
            byte[] bytes = resource.readAllBytes();
            exchange.getResponseHeaders().set("Content-Type", contentType + "; charset=utf-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
        }
    }

    private static void reply(HttpExchange exchange, int status, String contentType, String body)
            throws IOException {
        reply(exchange, status, contentType, body.getBytes(StandardCharsets.UTF_8));
    }

    private static void reply(HttpExchange exchange, int status, String contentType, byte[] bytes)
            throws IOException {
        exchange.getResponseHeaders().set("Content-Type", contentType + "; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length == 0 ? -1 : bytes.length);
        if (bytes.length > 0) {
            exchange.getResponseBody().write(bytes);
        }
    }

    private static int runDownload(LineInput input, Consumer<String> log, boolean uiWorker) {
        log.accept("Universal Video Downloader started");

        try {
            log.accept("Welcome to the Universal Video Downloader!");
            log.accept("Please enter the URL of the video you want to download (e.g., YouTube, Vimeo, Dailymotion):");

            String url = input.readLine();
            while (!url.startsWith("http")) {
                log.accept("Invalid URL. Please enter a valid URL.");
                url = input.readLine();
            }

            url = cleanYouTubeUrl(url);
            log.accept("URL captured. Wait while we find available streams for the video...");

            Process findAvailableStreams = new ProcessBuilder(
                    "yt-dlp", "--js-runtimes", "node", "-F", url
            ).redirectErrorStream(true).start();

            String output = new String(findAvailableStreams.getInputStream().readAllBytes(), StandardCharsets.UTF_8);

            int exitCode = findAvailableStreams.waitFor();

            log.accept("Exit code: " + exitCode);
            log.accept("Output: \n" + output);
            if (exitCode != 0) {
                return exitCode;
            }

            String formats;
            if (uiWorker) {
                log.accept("Please select one or two formats:");
                formats = input.readLine();
                if (!formats.matches("[^+\\s]+(?:\\+[^+\\s]+)?")) {
                    System.err.println("Select one or two format IDs.");
                    return 1;
                }
                log.accept("You have selected formats: " + formats);
            } else {
                log.accept("Please enter the format code/id of the video you want to download (e.g., 22 for 720p MP4):");
                String videoFormatCode = input.readLine();
                log.accept("You have selected format: " + videoFormatCode);
                log.accept("Now enter the format code/id of the audio you want to download (e.g., 140 for m4a):");
                String audioFormatCode = input.readLine();
                log.accept("You have selected audio format: " + audioFormatCode);
                formats = videoFormatCode + "+" + audioFormatCode;
            }

            log.accept("Starting download process of video and audio streams. This may take a while...");

            Path downloads = Path.of(System.getProperty("user.home"), "Downloads");
            Process downloadVideo = new ProcessBuilder(
                    "yt-dlp", "--js-runtimes", "node", "--newline", "--encoding", "utf-8",
                    "--paths", "home:" + downloads, "--no-simulate", "--no-quiet",
                    "--print", "after_move:Saved to: %(filepath)s", "-f", formats, url
            ).redirectErrorStream(true).start();

            try (BufferedReader lines = downloadVideo.inputReader(StandardCharsets.UTF_8)) {
                String line;
                while ((line = lines.readLine()) != null) {
                    log.accept(line);
                }
            }
            return downloadVideo.waitFor();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return 1;
        } catch (IOException | NoSuchElementException e) {
            StringWriter trace = new StringWriter();
            e.printStackTrace(new PrintWriter(trace));
            log.accept(trace.toString().stripTrailing());
            return 1;
        }
    }

    private static String cleanYouTubeUrl(String url) {
        URI link;
        try {
            link = URI.create(url);
        } catch (IllegalArgumentException e) {
            return url;
        }

        if (link.getHost() == null ||
                !("https".equalsIgnoreCase(link.getScheme()) || "http".equalsIgnoreCase(link.getScheme()))) {
            return url;
        }

        String host = link.getHost().toLowerCase(Locale.ROOT);
        String path = link.getRawPath();
        String videoLink = link.getScheme() + "://" + link.getRawAuthority() + path;
        if (host.equals("youtu.be") && path.matches("/[A-Za-z0-9_-]+/?")) {
            return videoLink;
        }
        if (!host.equals("youtube.com") && !host.endsWith(".youtube.com")) {
            return url;
        }
        if (path.matches("/(?:shorts|live|embed)/[A-Za-z0-9_-]+/?")) {
            return videoLink;
        }
        if (path.equals("/watch") && link.getRawQuery() != null) {
            for (String parameter : link.getRawQuery().split("&")) {
                if (parameter.matches("v=[A-Za-z0-9_-]+")) {
                    return videoLink + "?" + parameter;
                }
            }
        }
        return url;
    }

    @FunctionalInterface
    private interface LineInput {
        String readLine() throws InterruptedException;
    }
}