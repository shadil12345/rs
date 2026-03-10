const express = require('express');
const cors = require('cors');
const path = require('path');
const youtubedl = require('yt-dlp-exec');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Serve static files from the client/dist folder
app.use(express.static(path.join(__dirname, '../client/dist')));

// Fetch video info
app.get('/api/info', async (req, res) => {
    const { url } = req.query;
    if (!url) return res.status(400).json({ error: 'URL is required' });

    console.log(`Fetching info for: ${url}`);

    try {
        const info = await youtubedl(url, {
            dumpJson: true,
            noWarnings: true,
            noCheckCertificates: true,
            preferFreeFormats: true,
        });

        const formats = info.formats || [];

        // 1. Get Audio Formats (mp3)
        const mp3Formats = formats
            .filter(f => f.vcodec === 'none' && f.acodec !== 'none')
            .slice(0, 3)
            .map(f => ({
                format_id: f.format_id,
                extension: 'mp3',
                quality: f.format_note || (f.abr ? `${f.abr}kbps` : 'Audio'),
                filesize: f.filesize || f.filesize_approx || 0,
                type: 'mp3'
            }));

        // 2. Get Specific Video Resolutions (480p, 720p, 1080p)
        const targetHeights = [480, 720, 1080];
        const mp4Formats = [];

        targetHeights.forEach(height => {
            // Find existing combined formats first
            let format = formats.find(f => f.height === height && f.vcodec !== 'none' && f.acodec !== 'none' && f.ext === 'mp4');
            
            if (format) {
                mp4Formats.push({
                    format_id: format.format_id,
                    extension: 'mp4',
                    quality: `${height}p`,
                    filesize: format.filesize || format.filesize_approx || 0,
                    type: 'mp4'
                });
            } else {
                // Find best video-only format for this height
                format = formats.find(f => f.height === height && f.vcodec !== 'none' && f.ext === 'mp4');
                if (format) {
                    // Try to find best audio to estimate total size
                    const bestAudio = formats.find(f => f.vcodec === 'none' && f.acodec !== 'none' && (f.ext === 'm4a' || f.ext === 'mp4')) || 
                                     formats.find(f => f.vcodec === 'none' && f.acodec !== 'none');
                    
                    const videoSize = format.filesize || format.filesize_approx || 0;
                    const audioSize = bestAudio ? (bestAudio.filesize || bestAudio.filesize_approx || 0) : 0;
                    const totalSize = videoSize ? (videoSize + audioSize) : 0;

                    mp4Formats.push({
                        format_id: `bestvideo[height=${height}]+bestaudio/best[height=${height}]`,
                        extension: 'mp4',
                        quality: `${height}p (HD)`,
                        filesize: totalSize,
                        type: 'mp4'
                    });
                }
            }
        });

        res.json({
            title: info.title,
            thumbnail: info.thumbnail,
            duration: info.duration_string,
            formats: [...mp3Formats, ...mp4Formats]
        });
    } catch (error) {
        console.error('Error fetching info:', error);
        const msg = error.message || '';
        let userMsg = 'Failed to fetch video info. Please check the URL and try again.';
        if (msg.includes('Video unavailable') || msg.includes('unavailable')) {
            userMsg = 'This video is unavailable (private, deleted, or region-locked).';
        } else if (msg.includes('Sign in') || msg.includes('age')) {
            userMsg = 'This video requires sign-in or is age-restricted.';
        } else if (msg.includes('is not a valid URL')) {
            userMsg = 'Invalid URL. Please enter a valid video link.';
        }
        res.status(500).json({ error: userMsg, details: msg });
    }
});

// Download video/audio — streams the file to the client
app.get('/api/download', (req, res) => {
    const { url, format_id, type, filename, filesize } = req.query;
    if (!url || !format_id) return res.status(400).json({ error: 'URL and format_id are required' });

    console.log(`Downloading: ${url} (Format: ${format_id}, Type: ${type}, Filename: ${filename})`);

    const downloadName = filename ? `By Shadils and ${filename}` : 'download';
    const ext = type === 'mp3' ? 'mp3' : 'mp4';

    const fullFilename = `${downloadName}.${ext}`;
    const encodedFilename = encodeURIComponent(fullFilename).replace(/'/g, "%27");
    
    // filename="..." is for older browsers (sanitized fallback)
    // filename*=UTF-8''... is the modern standard for non-ASCII characters
    res.header('Content-Disposition', `attachment; filename="${downloadName.replace(/[^a-zA-Z0-9]/g, '_')}.${ext}"; filename*=UTF-8''${encodedFilename}`);
    res.header('Content-Type', type === 'mp3' ? 'audio/mpeg' : 'video/mp4');

    // Set Content-Length if filesize is provided and valid
    // Only skip for MP3 as extraction changes the size significantly
    if (type !== 'mp3' && filesize && !isNaN(filesize) && parseInt(filesize) > 0) {
        res.header('Content-Length', filesize);
    }

    const downloadArgs = {
        format: format_id,
        output: '-',
    };

    if (type === 'mp3') {
        downloadArgs.extractAudio = true;
        downloadArgs.audioFormat = 'mp3';
    }

    const proc = youtubedl.exec(url, downloadArgs);
    proc.stdout.pipe(res);

    proc.stderr.on('data', d => console.error('[yt-dlp stderr]', d.toString()));

    proc.on('error', err => {
        console.error('Download subprocess error:', err);
        if (!res.headersSent) res.status(500).send('Download failed');
    });

    proc.on('close', code => {
        if (code !== 0 && !res.writableEnded) {
            res.end();
        }
    });
});

// Catch-all route to serve the frontend for SPA
app.use((req, res) => {
    res.sendFile(path.join(__dirname, '../client/dist', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`✅ Server running on http://localhost:${PORT}`);
});
