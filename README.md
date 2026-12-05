# Universal Video Downloader

Universal Video Downloader is a Windows app for downloading media from YouTube and other sites supported by `yt-dlp`. It has a local browser interface and a terminal mode.

## Requirements

- Java 21 to run the app.
- `yt-dlp.exe` in the app's working directory or on `PATH`.
- Node.js on `PATH` for YouTube challenge solving.
- `ffmpeg` and `ffprobe` on `PATH` for merging separate video and audio streams.

## Start the app

Run `com.narvar.Main` with Java 21. Then open [http://localhost:8090](http://localhost:8090/) in your browser.

To run an existing JAR from Command Prompt, use Java 21 directly. This is useful if `java` on your `PATH` points to an older version. Replace the Java path and JAR filename with yours.

```cmd
"C:\path\to\jdk-21\bin\java.exe" -jar "easy-video-download.jar"
```

## Download a video

1. Paste the media URL and click **Find formats**.
2. Select one format or choose a video stream and an audio stream to merge.
3. Click **Download**. The app shows progress, speed, and estimated time when available.
4. When it finishes, check **Saved to** for the full path in your home folder's `Downloads` directory.


## Terminal mode

Pass `--cli` as a program argument to `com.narvar.Main` in IntelliJ or append it after the JAR filename:

```cmd
"C:\path\to\jdk-21\bin\java.exe" -jar "easy-video-download.jar" --cli
```

Enter a media URL, then the video and audio format IDs when prompted.
