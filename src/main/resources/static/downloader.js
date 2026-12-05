const urlForm = document.querySelector('#url-form');
const urlInput = document.querySelector('#video-url');
const formatForm = document.querySelector('#format-form');
const formatsTitle = document.querySelector('#formats-title');
const formatTable = document.querySelector('#format-table');
const youtubeFormats = document.querySelector('#youtube-formats');
const formatHeader = document.querySelector('#format-header');
const formatRows = document.querySelector('#format-rows');
const selectionCount = document.querySelector('#selection-count');
const formatSubmit = document.querySelector('#format-submit');
const status = document.querySelector('#status');
const progressPanel = document.querySelector('#progress-panel');
const progress = document.querySelector('#progress');
const progressDetail = document.querySelector('#progress-detail');
const requestError = document.querySelector('#request-error');
const output = document.querySelector('#output');
const outputToggle = document.querySelector('#output-toggle');

let currentOutput = '';
let pending = false;
let awaitingOutput = false;
let shownPhase;

const selectionLimit = 2;
const selected = new Set();
const formatButtons = new Map();

function parseFormats(lines) {
    const headerIndex = lines.findIndex(line => /^\s*ID\s+EXT\b/.test(line));
    if (headerIndex === -1) return { header: 'Format', rows: [] };

    const rows = [];
    for (const line of lines.slice(headerIndex + 1)) {
        if (/^\s*[-─]+\s*$/.test(line)) continue;
        const row = line.match(/^\s*([^\s+]+)\s+\S+/);
        if (!row || /^(?:\[|WARNING:|ERROR:|Please select)/.test(line)) break;
        rows.push({ id: row[1], line });
    }
    return { header: lines[headerIndex], rows };
}

function renderSelection(activeRequest) {
    for (const [id, { button, row }] of formatButtons) {
        const checked = selected.has(id);
        button.setAttribute('aria-pressed', String(checked));
        button.textContent = checked ? 'Selected' : 'Select';
        button.disabled = activeRequest || (!checked && selected.size >= selectionLimit);
        row.toggleAttribute('data-selected', checked);
    }
    selectionCount.textContent = formatButtons.size === 0
        ? 'No format rows found. See View output for details.'
        : selected.size + ' of ' + selectionLimit + ' selected';
    formatSubmit.disabled = activeRequest || selected.size === 0;
}

function formatPicker(id, row) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'format-picker';
    button.setAttribute('aria-label', 'Select format ' + id);
    button.addEventListener('click', () => {
        if (selected.has(id)) selected.delete(id);
        else if (selected.size < selectionLimit) selected.add(id);
        renderSelection(false);
    });
    formatButtons.set(id, { button, row });
    return button;
}

function parseYouTubeFormat({ id, line }) {
    const [source, transfer = '', ...codecColumns] = line.split(/[|\u2502]/);
    const [container, resolution, fps, channels] = source.trim().slice(id.length).trim()
        .match(/^(\S+)\s+(audio only|\d+x\d+|unknown|\d+p)(?:\s+(\d+(?:\.\d+)?))?(?:\s+(\d+))?$/i)
        ?.slice(1) ?? [];
    const [, size, bitrate, protocol] = transfer.trim()
        .match(/^(?:(~?\s*[\d.]+\s*[KMGT]?i?B)\s*)?(?:([\d.]+[kMG])\s*)?(\S+)?$/i) ?? [];
    const codecs = codecColumns.join('|').trim();
    const [, videoCodec, videoRate, audioCodec, audioRate, sampleRate, notes] = codecs.match(
        /^(audio only|images|\S+)(?:\s+([\d.]+[kMG]))?(?:\s+(video only|\S+))?(?:\s+([\d.]+[kMG]))?(?:\s+([\d.]+k))?(?:\s+(.*))?$/i
    ) ?? [];
    const storyboard = videoCodec === 'images' || container === 'mhtml';
    const audioOnly = resolution === 'audio only' || videoCodec === 'audio only';
    const videoOnly = audioCodec === 'video only';
    const group = storyboard ? 'Storyboards' : audioOnly ? 'Audio only' :
        videoOnly ? 'Video only' : resolution ? 'Video + audio' : 'Other formats';
    const title = size ?? 'Size unavailable';
    const rate = value => value?.replace(/k$/i, ' kbps');

    return {
        id, title, group,
        notes: storyboard ? '' : notes,
        fields: [
            ['Format', container?.toUpperCase()],
            ['FPS', audioOnly ? undefined : fps],
            ['Bitrate', rate(bitrate)],
            ['Video codec', storyboard || audioOnly ? undefined : videoCodec],
            ['Audio codec', storyboard || videoOnly ? undefined : audioCodec],
            ['Video bitrate', rate(videoRate)],
            ['Audio bitrate', rate(audioRate)],
            ['Channels', audioOnly ? (channels ?? fps) : channels],
            ['Sample rate', sampleRate?.replace(/k$/i, ' kHz')],
            ['Protocol', protocol]
        ].filter(([, value]) => value && value !== 'unknown' && value !== '-')
    };
}

function showYouTubeFormats(rows) {
    const groups = new Map(['Video + audio', 'Video only', 'Audio only', 'Storyboards', 'Other formats']
        .map(group => [group, []]));
    for (const row of rows) {
        const format = parseYouTubeFormat(row);
        groups.get(format.group).push(format);
    }

    for (const [group, formats] of groups) {
        if (!formats.length) continue;
        const section = document.createElement('section');
        const heading = document.createElement('h3');
        heading.textContent = group;
        const grid = document.createElement('div');
        grid.className = 'format-grid';
        for (const { id, title, fields, notes } of formats) {
            const card = document.createElement('article');
            card.className = 'format-card';
            const header = document.createElement('header');
            const name = document.createElement('h4');
            name.textContent = title;
            header.append(name, formatPicker(id, card));

            const details = document.createElement('dl');
            const idField = ['Format ID', id];
            for (const [label, value] of [...fields, idField]) {
                const chip = document.createElement('div');
                const field = document.createElement('dt');
                const data = document.createElement('dd');
                field.textContent = label;
                data.textContent = value;
                chip.append(field, data);
                details.append(chip);
            }
            card.append(header, details);
            if (notes) {
                const info = document.createElement('p');
                info.textContent = notes;
                card.append(info);
            }
            grid.append(card);
        }
        section.append(heading, grid);
        youtubeFormats.append(section);
    }
}

function showFormats({ header, rows }, isYouTube) {
    selected.clear();
    formatButtons.clear();
    formatRows.replaceChildren();
    youtubeFormats.replaceChildren();
    formatsTitle.textContent = isYouTube ? 'YouTube formats' : 'Available formats';
    formatTable.hidden = isYouTube;
    youtubeFormats.hidden = !isYouTube;
    if (isYouTube) {
        showYouTubeFormats(rows);
        return;
    }

    formatHeader.textContent = header;
    formatHeader.className = 'format-line';
    for (const { id, line } of rows) {
        const row = formatRows.insertRow();
        row.insertCell().append(formatPicker(id, row));
        const details = row.insertCell();
        details.className = 'format-line';
        details.textContent = line;
    }
}

function readState(text) {
    const lines = text.trimEnd().split('\n');
    const last = lines.at(-1);
    const start = lines.findIndex(line => line.startsWith('Starting download process'));
    const exit = last.match(/^Java CLI exited \(code (\d+)\)\.$/);
    if (exit) {
        return exit[1] === '0'
            ? {
                phase: 'done',
                message: 'Download complete',
                percent: 100,
                detail: lines.slice(start + 1).filter(line => line.startsWith('Saved to: ')).join('\n')
            }
            : {
                phase: 'failed',
                message: start === -1
                    ? 'Could not find formats. View output for details.'
                    : 'The download could not finish. View output for details.'
            };
    }
    if (!last || last.startsWith('Invalid URL.')) {
        return { phase: 'url', message: last ? 'Enter a valid video URL.' : '' };
    }

    if (start !== -1) {
        const downloadLines = lines.slice(start + 1);
        if (downloadLines.some(line => line.startsWith('[Merger]'))) {
            return { phase: 'download', message: 'Merging selected streams' };
        }

        const destinations = downloadLines.filter(line =>
            line.startsWith('[download] Destination:') || /\bhas already been downloaded\b/.test(line));
        const destination = destinations.at(-1);
        const progressLines = destination
            ? downloadLines.slice(downloadLines.lastIndexOf(destination) + 1)
            : downloadLines;
        const match = progressLines.map(line => line.match(/^\[download\]\s+([\d.]+)%(?:\s|$)/)).filter(Boolean).at(-1);
        const percent = match ? Math.min(100, Number(match[1])) : undefined;
        const formats = lines.find(line => line.startsWith('You have selected formats: '))?.split(': ').at(-1).split('+') ?? [];
        const format = formats.find(id => destination?.includes('.f' + id + '.')) ??
            (formats.length === 1 ? formats[0] : undefined);
        const message = destination || match
            ? (format ? 'Downloading format ' + format : 'Downloading selected formats')
            : 'Preparing download';
        const speed = match?.input.match(/\bat\s+(\S+\/s)\b/)?.[1];
        const eta = match?.input.match(/\bETA\s+([\d:]+)/)?.[1];
        const detail = [percent === undefined ? '' : percent + '%', speed, eta && 'ETA ' + eta]
            .filter(Boolean).join(' · ');
        return { phase: 'download', message, percent, detail };
    }

    if (last.startsWith('Please select one or two formats:')) {
        return {
            phase: 'formats',
            formats: parseFormats(lines),
            isYouTube: lines.some(line => /^\[youtube(?::tab)?\]/.test(line))
        };
    }

    return { phase: 'lookup', message: 'Finding available formats' };
}

function render() {
    const state = readState(currentOutput);
    const choosingFormat = state.phase === 'formats';
    const showUrl = ['url', 'done', 'failed'].includes(state.phase);
    const activeRequest = pending || awaitingOutput;
    const busy = state.phase === 'lookup' || state.phase === 'download' || activeRequest;

    urlForm.hidden = !showUrl;
    urlForm.querySelector('button').disabled = activeRequest;
    urlInput.disabled = activeRequest;
    formatForm.hidden = !choosingFormat;
    if (choosingFormat) {
        if (shownPhase !== state.phase) showFormats(state.formats, state.isYouTube);
        renderSelection(activeRequest);
    }

    const message = activeRequest && state.phase !== 'download'
        ? (showUrl ? 'Finding available formats' : 'Preparing download')
        : state.message ?? '';
    if (status.textContent !== message) status.textContent = message;

    progressPanel.hidden = !busy && state.phase !== 'done';
    if (state.percent === undefined || activeRequest) progress.removeAttribute('value');
    else progress.value = state.percent;
    progressDetail.textContent = activeRequest ? '' : state.detail ?? '';
    shownPhase = state.phase;
}

async function sendInput(value) {
    if (pending || awaitingOutput || !value.trim()) return;
    pending = true;
    awaitingOutput = true;
    requestError.textContent = '';
    render();
    try {
        const response = await fetch('./input', {
            method: 'POST',
            headers: { 'X-Downloader-UI': '1' },
            body: value.trim()
        });
        if (!response.ok) throw new Error(await response.text());
    } catch (error) {
        awaitingOutput = false;
        requestError.textContent = error.message;
    } finally {
        pending = false;
        render();
    }
}

urlForm.addEventListener('submit', event => {
    event.preventDefault();
    sendInput(urlInput.value);
});

formatForm.addEventListener('submit', event => {
    event.preventDefault();
    sendInput([...selected].join('+'));
});

outputToggle.addEventListener('click', () => {
    output.hidden = !output.hidden;
    outputToggle.textContent = output.hidden ? 'View output' : 'Hide output';
    outputToggle.setAttribute('aria-expanded', String(!output.hidden));
});

async function readOutput() {
    try {
        const response = await fetch('./output');
        if (!response.ok) throw new Error('Could not read CLI output.');
        const text = await response.text();
        if (text !== currentOutput) {
            currentOutput = text;
            awaitingOutput = false;
            const atBottom = output.scrollHeight - output.scrollTop - output.clientHeight < 4;
            output.textContent = text;
            if (atBottom) output.scrollTop = output.scrollHeight;
            render();
        }
    } catch {
        requestError.textContent = 'Could not connect to the local Java UI.';
    } finally {
        setTimeout(readOutput, 300);
    }
}

render();
readOutput();