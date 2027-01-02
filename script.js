// Onion Tunnels website scripts

// The desktop apps are files of this site. install.sh has the same addresses.
const MAC_APP = 'downloads/Onion-Tunnels-0.0.19-apple-silicon.dmg';
const LINUX_APP = 'downloads/Onion-Tunnels-0.0.19-amd64.deb';

// The last version on GitHub. Only Linux on ARM still gets it.
const ELTOR_VERSION = '0.0.18';

document.addEventListener('DOMContentLoaded', () => {
    initCopyButtons();
    markPlatform();
    setupDownloadLinks();
    setupLinkedDetails();
    setupSpeedTest();
    setupDemoLinks();
    initNavToggle();
    document.getElementById('current-year').textContent = new Date().getFullYear();
});

/**
 * Direct download URL for the visitor's platform
 */
function getDownloadUrl(platform) {
    if (platform === 'macos') return MAC_APP;
    if (platform === 'android') return `/downloads/Onion-Tunnels-Android-${getAndroidArch()}.apk`;
    if (platform !== 'linux') return null;
    if (getLinuxArch() === 'amd64') return LINUX_APP;
    return `https://github.com/el-tor/eltor-app/releases/download/v${ELTOR_VERSION}/eltor_vpn_${ELTOR_VERSION}_arm64.deb`;
}

function getAndroidArch() {
    // Android browsers often omit the CPU. Keep both builds available in the FAQ.
    if (getPlatform() !== 'android') return 'arm64-v8a';
    return /(?:^|[^a-z0-9])(x86_64|amd64|x64)\b/i.test(`${navigator.userAgent} ${navigator.platform}`)
        ? 'x86_64' : 'arm64-v8a';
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
    const userAgent = (navigator.userAgent || '').toLowerCase();
    const platform = (navigator.platform || '').toLowerCase();

    // Mobile user agents can also mention Mac or Linux.
    if (/iphone|ipad|ipod/.test(`${userAgent} ${platform}`) ||
        (platform.includes('mac') && navigator.maxTouchPoints > 1)) return 'ios';
    if (userAgent.includes('android') || platform.includes('android') ||
        navigator.userAgentData?.platform === 'Android') return 'android';
    if (platform.includes('mac') || userAgent.includes('mac')) return 'macos';
    if (platform.includes('win') || userAgent.includes('win')) return 'windows';
    if (platform.includes('linux') || userAgent.includes('linux')) return 'linux';
    return null;
}

/**
 * Setup download links with direct download URLs
 */
function setupDownloadLinks() {
    const own = getPlatform();
    document.querySelectorAll('.get-buttons [data-platform]').forEach(link => {
        const platform = link.dataset.platform;
        link.href = getDownloadUrl(platform);
        if (platform === own) {
            link.classList.add('button-main');
            link.querySelector('span').textContent = link.getAttribute('aria-label');
            link.parentElement.prepend(link);
        }
    });

    const options = document.getElementById('download') ? '#download' : './#download';
    const url = own === 'ios' ? options : getDownloadUrl(own);
    if (!url) return;
    document.querySelectorAll('[data-download]').forEach(link => {
        link.href = url;
        if (own === 'ios') link.textContent = 'Downloads';
    });
}

function setupLinkedDetails() {
    // Direct links and repeated clicks should both expand the destination.
    const openTarget = () => {
        const target = document.getElementById(location.hash.slice(1));
        if (target?.matches('details')) target.open = true;
    };
    openTarget();
    window.addEventListener('hashchange', openTarget);
    document.querySelectorAll('details[id]').forEach(details => {
        document.querySelectorAll(`a[href="#${details.id}"]`).forEach(link => {
            link.addEventListener('click', () => { details.open = true; });
        });
    });
}

/**
 * Show only the notes relevant to this device
 */
function markPlatform() {
    const platform = getPlatform();
    const windowsNote = document.querySelector('.windows-only-note');
    const iosNote = document.querySelector('.ios-only-note');
    if (windowsNote) windowsNote.hidden = platform !== 'windows';
    if (iosNote) iosNote.hidden = platform !== 'ios';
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
 * These links open a chat in the demo with something to open. Without scripts they just go to the demo.
 */
function setupDemoLinks() {
    const demo = document.querySelector('.demo');
    document.querySelectorAll('[data-demo-scene]').forEach(link => link.addEventListener('click', event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        const open = () => demo.contentWindow.openScene?.(link.dataset.demoScene);
        if (demo.contentWindow.openScene) open();
        else {
            demo.addEventListener('load', open, { once: true });
            demo.loading = 'eager';
        }
        const header = document.querySelector('.header').offsetHeight;
        scrollTo({ top: demo.getBoundingClientRect().top + scrollY - header - 8 });
    }));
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

// The charts and films have independent tab lists. Without JS all panels stay visible.
function setupTabs(list) {
    const section = list.closest('section');
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')));

    function select(index) {
        tabs.forEach((tab, i) => {
            tab.setAttribute('aria-selected', i === index);
            tab.tabIndex = i === index ? 0 : -1;
            panels[i].hidden = i !== index;
        });
    }

    // A direct link to a panel should also bring its selector into view.
    function followLink() {
        const index = panels.findIndex(panel => panel.id === location.hash.slice(1));
        if (index < 0) return;
        select(index);
        section.scrollIntoView();
    }

    tabs.forEach((tab, i) => {
        panels[i].setAttribute('role', 'tabpanel');
        panels[i].setAttribute('aria-labelledby', tab.id);
        panels[i].tabIndex = 0;
        tab.addEventListener('click', () => {
            select(i);
            history.replaceState(history.state, '', '#' + panels[i].id);
        });
        tab.addEventListener('keydown', event => {
            const next = {
                ArrowLeft: (i + tabs.length - 1) % tabs.length,
                ArrowRight: (i + 1) % tabs.length,
                Home: 0,
                End: tabs.length - 1,
            }[event.key];
            if (next === undefined) return;
            event.preventDefault();
            tabs[next].focus();
            tabs[next].click();
        });
    });
    list.hidden = false;
    select(0);
    followLink();
    window.addEventListener('hashchange', followLink);
}

document.querySelectorAll('.topic-tabs').forEach(setupTabs);
document.querySelectorAll('.film').forEach(initFilm);

// Keep one path for the illustration, still frame and moving services.
function drawTunnel() {
    const picture = document.querySelector('.hero-shots');
    if (!picture) return;

    const tunnel = picture.querySelector('.tunnel');
    const path = picture.querySelector('#tunnel-path');
    const blocks = picture.querySelectorAll('.block');
    const desktopPath = path.getAttribute('d');
    const desktopBox = tunnel.getAttribute('viewBox');
    const compact = matchMedia('(max-width: 760px)');
    const draw = () => {
        const small = compact.matches;
        tunnel.setAttribute('viewBox', small ? '0 0 800 508' : desktopBox);
        const { width, height } = tunnel.viewBox.baseVal;
        picture.querySelector('.alice').setAttribute('transform', `translate(16 ${small ? 4 : 60})`);
        picture.querySelector('.bob').setAttribute('transform', `translate(${width - 214} ${small ? 4 : 60})`);
        path.setAttribute('d', small
            ? 'M115 154V318A112 112 0 0 0 227 430H573A112 112 0 0 0 685 318V154'
            : desktopPath);
        const length = path.getTotalLength();
        blocks.forEach((block, i) => {
            const spot = path.getPointAtLength(length * (i + 1) / (blocks.length + 1));
            block.classList.add('in-tunnel');
            block.style.left = `${spot.x / width * 100}%`;
            block.style.top = `${spot.y / height * 100}%`;
        });
    };
    draw();
    compact.addEventListener('change', draw);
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
