// Onion Tunnels website scripts

// The apps are files of this site. install.sh has the same addresses.
const MAC_APP = 'downloads/Onion-Tunnels-0.0.19-apple-silicon.dmg';
const LINUX_APP = 'downloads/Onion-Tunnels-0.0.19-amd64.deb';

// The last version on GitHub. Only Linux on ARM still gets it.
const ELTOR_VERSION = '0.0.18';

document.addEventListener('DOMContentLoaded', () => {
    initCopyButtons();
    markPlatform();
    setupDownloadLinks();
    setupHeroDownload();
    setupSpeedTest();
    initNavToggle();
    document.getElementById('current-year').textContent = new Date().getFullYear();
});

/**
 * Direct download URL of the current release for 'macos' or 'linux'
 */
function getDownloadUrl(platform) {
    if (platform === 'macos') return MAC_APP;
    if (getLinuxArch() === 'amd64') return LINUX_APP;
    return `https://github.com/el-tor/eltor-app/releases/download/v${ELTOR_VERSION}/eltor_vpn_${ELTOR_VERSION}_arm64.deb`;
}

function getLinuxArch() {
    const isArm = /aarch64|arm64/i.test(navigator.userAgent) ||
                  /aarch64|arm64/i.test(navigator.platform);
    return isArm ? 'arm64' : 'amd64';
}

/**
 * Get user's platform from user agent and navigator
 */
function getPlatform() {
    const userAgent = navigator.userAgent.toLowerCase();
    const platform = navigator.platform.toLowerCase();

    // Phones and tablets have no build. Their user agents also mention "Mac" or "Linux".
    if (/android|iphone|ipad|ipod/.test(userAgent) ||
        (platform.includes('mac') && navigator.maxTouchPoints > 1)) {
        return null;
    }
    if (platform.includes('mac') || userAgent.includes('mac')) return 'macos';
    if (platform.includes('win') || userAgent.includes('win')) return 'windows';
    if (platform.includes('linux') || userAgent.includes('linux')) return 'linux';
    return null;
}

/**
 * Setup download links with direct download URLs
 */
function setupDownloadLinks() {
    ['macos', 'linux'].forEach(platform => {
        const link = document.querySelector(`.hero-download-alt[data-platform="${platform}"]`);
        if (link) link.href = getDownloadUrl(platform);
    });

    // Without a build for the visitor's platform (Windows, phones) the buttons
    // keep their link to the list of releases.
    const own = getPlatform();
    if (own !== 'macos' && own !== 'linux') return;
    document.querySelectorAll('[data-download]').forEach(link => {
        link.href = getDownloadUrl(own);
    });
}

/**
 * Name the visitor's platform on the main hero button
 */
function setupHeroDownload() {
    const button = document.getElementById('hero-download');
    const platform = getPlatform();
    if (!button || (platform !== 'macos' && platform !== 'linux')) return;

    document.getElementById('hero-download-label').textContent =
        `Download for ${platform === 'macos' ? 'macOS' : 'Linux'}`;

    const icon = button.querySelector('.hero-download-icon');
    icon.querySelector('use').setAttribute('href', `#icon-${platform}`);
    icon.removeAttribute('hidden');

    // The main button already covers this platform
    document.querySelector(`.hero-download-alt[data-platform="${platform}"]`).hidden = true;
}

/**
 * Show the Windows note on Windows
 */
function markPlatform() {
    const windowsNote = document.querySelector('.windows-only-note');
    if (windowsNote) windowsNote.hidden = getPlatform() !== 'windows';
}

/**
 * Copy buttons next to the install commands
 */
function initCopyButtons() {
    document.querySelectorAll('.terminal').forEach(terminal => {
        const button = terminal.querySelector('.copy-btn');
        const code = terminal.querySelector('code');
        button.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(code.textContent);
            } catch {
                // No clipboard access: select the command so it can be copied by hand
                getSelection().selectAllChildren(code);
                return;
            }
            const icon = button.innerHTML;
            if (button.classList.contains('copied')) return;
            button.classList.add('copied');
            button.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m20 6-11 11-5-5" /></svg>';
            setTimeout(() => {
                button.classList.remove('copied');
                button.innerHTML = icon;
            }, 2000);
        });
    });
}

/**
 * Menu for narrow screens
 */
function initNavToggle() {
    const button = document.getElementById('nav-more-btn');
    const menu = document.getElementById('nav-secondary');
    const show = open => {
        menu.classList.toggle('active', open);
        button.setAttribute('aria-expanded', open);
    };

    button.addEventListener('click', () => show(!menu.classList.contains('active')));
    document.addEventListener('click', (e) => {
        if (!button.contains(e.target)) show(false);
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') show(false);
    });
}

/**
 * A film plays while it is on screen
 */
function initFilm(film) {
    const videos = [...film.querySelectorAll('video')];
    const button = film.querySelector('.film-button');
    let wanted = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let visible = false;

    const update = () => {
        videos.forEach(video => {
            // Only the one for this screen width is shown
            if (wanted && visible && video.offsetWidth) video.play().catch(() => {});
            else video.pause();
        });
        button.classList.toggle('still', !wanted);
        button.setAttribute('aria-label', wanted ? 'Pause the film' : 'Play the film');
    };

    button.addEventListener('click', () => {
        wanted = !wanted;
        update();
    });
    film.querySelector('.film-restart').addEventListener('click', () => {
        videos.forEach(video => { video.currentTime = 0; });
        wanted = true;
        update();
    });
    new IntersectionObserver(entries => {
        visible = entries.at(-1).isIntersecting;
        update();
    }, { threshold: 0.35 }).observe(film);
    addEventListener('resize', update);
    update();
}

document.querySelectorAll('.film').forEach(initFilm);

// What it is not: the crosses draw themselves once the list is on screen
document.querySelectorAll('.nots').forEach(list => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    list.classList.add('waiting');
    const seen = new IntersectionObserver(entries => {
        if (!entries.at(-1).isIntersecting) return;
        seen.disconnect();
        list.classList.remove('waiting');
    }, { threshold: 0.4 });
    seen.observe(list);
});

/**
 * The hero picture is as high as the text beside it: Bob at the top, Alice at the
 * bottom, and one curve of tunnel between them. blocks.js moves the services.
 */
function drawTunnel() {
    const picture = document.querySelector('.hero-shots');
    if (!picture) return;

    const text = document.querySelector('.hero-text');
    const path = document.getElementById('tunnel-path');
    const still = [...picture.querySelectorAll('.block')].slice(0, 4);
    const draw = () => {
        const { left, right, height } = text.getBoundingClientRect();
        const beside = picture.getBoundingClientRect().left > (left + right) / 2;
        const high = beside ? Math.min(640, Math.max(440, height / picture.offsetWidth * 640)) : 476;
        const alice = high - 156, bob = 8;
        picture.querySelector('.tunnel').setAttribute('viewBox', `0 0 640 ${high}`);
        picture.querySelector('.alice').setAttribute('transform', `translate(16 ${alice})`);
        path.setAttribute('d', `M186 ${alice + 67}H216A104 104 0 0 0 320 ${alice - 37}V${bob + 171}A104 104 0 0 1 424 ${bob + 67}H454`);
        still.forEach((block, i) => {
            const spot = path.getPointAtLength(path.getTotalLength() * (i + 0.5) / 4);
            block.style.left = `${spot.x / 6.4}cqw`;
            block.style.top = `${spot.y / 6.4}cqw`;
        });
    };
    draw();
    new ResizeObserver(draw).observe(text);
}

drawTunnel();

/**
 * The example speed test: counts up when it comes into view, then wavers a little
 */
function setupSpeedTest() {
    const badge = document.querySelector('.speed');
    if (!badge || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const values = [...badge.querySelectorAll('[data-speed]')];
    let timer = 0, ticks = 0;
    const tick = () => {
        ticks++;
        const part = Math.min(1, ticks / 16);
        const waver = part === 1 && ticks % 8 === 0;
        if (part === 1 && !waver && ticks > 16) return;
        values.forEach(value => {
            const target = Number(value.dataset.speed);
            value.textContent = Math.round(target * (1 - (1 - part) ** 2) + (waver ? Math.random() * 4 - 2 : 0));
        });
    };
    new IntersectionObserver(([entry]) => {
        clearInterval(timer);
        ticks = 0;
        if (entry.isIntersecting) timer = setInterval(tick, 90);
    }).observe(badge);
}
