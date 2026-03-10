const API_BASE = '/api';

// DOM references
const videoInput = document.getElementById('video-url');
const getBtn = document.getElementById('get-btn');
const mainLoader = document.getElementById('main-loader');
const modalOverlay = document.getElementById('modal-overlay');
const modalClose = document.getElementById('modal-close');
const fileNameEl = document.getElementById('file-name');
const durationEl = document.getElementById('video-duration');
const thumbnailEl = document.getElementById('thumbnail');
const mp3Container = document.getElementById('mp3-formats');
const mp4Container = document.getElementById('mp4-formats');
const nextUrlInput = document.getElementById('next-url');
const nextGetBtn = document.getElementById('next-get-btn');

let currentUrl = '';

// ─── Fullscreen ───────────────────────────────────────────────────────────────
function toggleFullscreen() {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(err => {
            console.warn('Could not enter fullscreen:', err);
        });
    } else {
        document.exitFullscreen();
    }
}

// Update the hint text when fullscreen state changes
document.addEventListener('fullscreenchange', () => {
    const hint = document.getElementById('fs-hint');
    if (hint) {
        hint.textContent = document.fullscreenElement
            ? '⛶  EXIT FULLSCREEN · Ctrl+F'
            : '⛶  FULLSCREEN · Ctrl+F';
    }
});

// Click on the hero title to toggle fullscreen
document.querySelector('.hero').addEventListener('click', toggleFullscreen);

// ─── Fetch video info ─────────────────────────────────────────────────────────
async function fetchInfo(url) {
    url = url.trim();
    if (!url) return;

    setLoading(true);

    try {
        const res = await fetch(`${API_BASE}/info?url=${encodeURIComponent(url)}`);
        const data = await res.json();

        if (data.error) throw new Error(data.error);

        currentUrl = url;
        renderModal(data, url);
    } catch (err) {
        alert(`⚠️ ${err.message || 'Failed to fetch video info. Please try again.'}`);
        console.error(err);
    } finally {
        setLoading(false);
    }
}

function setLoading(on) {
    getBtn.disabled = on;
    nextGetBtn.disabled = on;
    mainLoader.style.display = on ? 'block' : 'none';
}

// ─── Render download modal ────────────────────────────────────────────────────
function renderModal(data, url) {
    fileNameEl.textContent = data.title || 'Unknown Title';
    durationEl.textContent = data.duration || '';
    thumbnailEl.src = data.thumbnail || '';

    mp3Container.innerHTML = '';
    mp4Container.innerHTML = '';

    const mp3s = data.formats.filter(f => f.type === 'mp3');
    const mp4s = data.formats.filter(f => f.type === 'mp4');

    if (mp3s.length) {
        mp3s.forEach(f => mp3Container.appendChild(makeBtn(f, url, data.title)));
    } else {
        mp3Container.innerHTML = '<p class="empty-format">Not available</p>';
    }

    if (mp4s.length) {
        mp4s.forEach(f => mp4Container.appendChild(makeBtn(f, url, data.title)));
    } else {
        mp4Container.innerHTML = '<p class="empty-format">Not available</p>';
    }

    openModal();
}

function makeBtn(format, url, title) {
    const btn = document.createElement('button');
    btn.className = 'download-pill';

    const size = format.filesize
        ? `${(format.filesize / (1024 * 1024)).toFixed(1)} MB`
        : '';

    if (format.type === 'mp3') {
        btn.textContent = size ? `${format.quality} (${size})` : format.quality;
    } else {
        btn.textContent = size ? `${format.quality} (${size})` : format.quality;
    }

    btn.title = `Download ${format.type.toUpperCase()} — ${btn.textContent}`;
    btn.onclick = () => download(url, format.format_id, format.type, title, format.filesize);
    return btn;
}

// ─── Download with Progress Tracking ──────────────────────────────────────────
async function download(url, format_id, type, title, filesize) {
    const filenameParam = title ? `&filename=${encodeURIComponent(title)}` : '';
    const sizeParam = filesize ? `&filesize=${filesize}` : '';
    const downloadUrl = `${API_BASE}/download?url=${encodeURIComponent(url)}&format_id=${encodeURIComponent(format_id)}&type=${encodeURIComponent(type)}${filenameParam}${sizeParam}`;

    // Show progress UI
    const progressSection = document.getElementById('progress-section');
    const progressBarFill = document.getElementById('progress-bar-fill');
    const progressPercent = document.getElementById('progress-percent');
    const progressDetails = document.getElementById('progress-details');
    const progressStatus = document.getElementById('progress-status');

    progressSection.style.display = 'flex';
    progressBarFill.style.width = '0%';
    progressPercent.textContent = '0%';
    progressStatus.textContent = 'Downloading...';
    progressDetails.textContent = `0 MB of ${(filesize / (1024 * 1024)).toFixed(1)} MB`;

    try {
        const response = await fetch(downloadUrl);
        if (!response.ok) throw new Error('Download failed');

        const reader = response.body.getReader();
        const contentLength = +response.headers.get('Content-Length') || filesize;
        
        let receivedLength = 0;
        const chunks = [];

        while(true) {
            const {done, value} = await reader.read();
            if (done) break;

            chunks.push(value);
            receivedLength += value.length;

            if (contentLength) {
                const percent = Math.round((receivedLength / contentLength) * 100);
                progressBarFill.style.width = `${percent}%`;
                progressPercent.textContent = `${percent}%`;
                progressDetails.textContent = `${(receivedLength / (1024 * 1024)).toFixed(1)} MB of ${(contentLength / (1024 * 1024)).toFixed(1)} MB`;
            } else {
                progressDetails.textContent = `${(receivedLength / (1024 * 1024)).toFixed(1)} MB downloaded`;
            }
        }

        progressStatus.textContent = 'Saving...';
        const blob = new Blob(chunks);
        const blobUrl = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = blobUrl;
        const ext = type === 'mp3' ? 'mp3' : 'mp4';
        a.download = title ? `By Shadils and ${title}.${ext}` : `download.${ext}`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);

        progressStatus.textContent = 'Finished!';
        setTimeout(() => {
            progressSection.style.display = 'none';
        }, 3000);

    } catch (err) {
        console.error('Download error:', err);
        alert('Download failed. Falling back to standard method.');
        // Fallback
        window.location.href = downloadUrl;
        progressSection.style.display = 'none';
    }
}

function openModal() { modalOverlay.style.display = 'flex'; }
function closeModal() { modalOverlay.style.display = 'none'; nextUrlInput.value = ''; }

// ─── Event listeners ──────────────────────────────────────────────────────────
getBtn.addEventListener('click', () => fetchInfo(videoInput.value));
videoInput.addEventListener('keydown', e => { if (e.key === 'Enter') fetchInfo(videoInput.value); });

nextGetBtn.addEventListener('click', () => fetchInfo(nextUrlInput.value));
nextUrlInput.addEventListener('keydown', e => { if (e.key === 'Enter') fetchInfo(nextUrlInput.value); });

modalClose.addEventListener('click', closeModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) closeModal(); });
document.addEventListener('keydown', e => {
    // Ctrl+F → toggle fullscreen (override browser find)
    if (e.ctrlKey && e.key === 'f') {
        e.preventDefault();
        toggleFullscreen();
        return;
    }
    // Escape → exit fullscreen first, then close modal
    if (e.key === 'Escape') {
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            closeModal();
        }
    }
});

// ─── How it Works Slider ──────────────────────────────────────────────────────
const hiwTrack = document.getElementById('hiw-track');
const hiwDots = document.querySelectorAll('.hiw-dot');
let currentSlide = 0;
const totalSlides = hiwDots.length;
let sliderInterval;

function goToSlide(index) {
    currentSlide = index;
    // Move the track (-100%, -200%, etc. divided by 4 since the track is 400% wide,
    // so moving one slide is moving 25% of the total track width)
    hiwTrack.style.transform = `translateX(-${currentSlide * 25}%)`;

    // Update dots
    hiwDots.forEach(dot => dot.classList.remove('active'));
    hiwDots[currentSlide].classList.add('active');
}

function nextSlide() {
    goToSlide((currentSlide + 1) % totalSlides);
}

function startSlider() {
    sliderInterval = setInterval(nextSlide, 5000); // 5 seconds per slide
}

function resetSliderInterval() {
    clearInterval(sliderInterval);
    startSlider();
}

// User clicks a dot
hiwDots.forEach(dot => {
    dot.addEventListener('click', (e) => {
        const index = parseInt(e.target.dataset.index, 10);
        goToSlide(index);
        resetSliderInterval(); // Prevent it from instantly sliding again
    });
});

// Start auto-slider
startSlider();
