// Blocks leave the tunnel, bounce past the downloads and demo, then fade out.
// All seven drop again in the last section. On phones they stay in the tunnel.
// Physics: Matter.js. With reduced motion the blocks just stay in the hero.
(() => {
    const originals = [...document.querySelectorAll('.hero .block')];
    if (!window.Matter || !originals.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const { Bodies, Body, Composite, Constraint, Engine, Query } = Matter;
    const RESTITUTION = 0.3, FRICTION = 0.6;
    const STEP = 1000 / 120;
    const phone = matchMedia('(max-width: 640px), (max-height: 480px)');
    const BLOCK = 1, EDGE = 2, THING = 4, INTRO = 8;
    const $ = selector => document.querySelector(selector);
    const all = selector => [...document.querySelectorAll(selector)];
    const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
    const pageTop = el => el.getBoundingClientRect().top + scrollY;
    const pageBottom = el => el.getBoundingClientRect().bottom + scrollY;

    function fade(progress) {
        const t = Math.max(0, Math.min(1, progress));
        return t * t * (3 - 2 * t);
    }

    const layer = document.createElement('div');
    layer.className = 'block-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);

    // The ink of each letter, so blocks tumble over the shapes of the words.
    function letters(title, gap = 0) {
        const style = getComputedStyle(title);
        const pen = document.createElement('canvas').getContext('2d');
        pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        const font = pen.measureText('x');
        const texts = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        const boxes = [];
        while (texts.nextNode()) {
            const node = texts.currentNode;
            for (let i = 0; i < node.length; i++) {
                if (!node.data[i].trim()) continue;
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const cell = range.getBoundingClientRect();
                const ink = pen.measureText(node.data[i]);
                const spare = (cell.height - font.fontBoundingBoxAscent - font.fontBoundingBoxDescent) / 2;
                const baseline = cell.top + spare + font.fontBoundingBoxAscent;
                boxes.push({
                    left: cell.left - gap, width: cell.width + gap * 2,
                    top: baseline - ink.actualBoundingBoxAscent - gap,
                    height: ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent + gap * 2,
                });
            }
        }
        return boxes.filter(box => box.width > 0 && box.height > 0);
    }

    const solid = (box, category = THING, radius = 0) => Bodies.rectangle(
        box.left + box.width / 2, box.top + scrollY + box.height / 2, box.width, box.height,
        { isStatic: true, friction: 0.5, chamfer: radius ? { radius } : null, collisionFilter: { category } });

    // Each scene measures its own surfaces and steers its blocks. When it
    // releases a block, gravity and the collisions with those surfaces take over.
    function playground(scene) {
        const engine = Engine.create({ gravity: { x: 0, y: 2.1 }, positionIterations: 8 });
        const world = engine.world;
        let blocks = [], things = [], floorY, width;
        let grab = null, frame = 0, last = 0, stirred = 0, moved = 0, seen = [];

        function build() {
            const old = blocks;
            Composite.clear(world, false);
            grab = null;
            width = document.documentElement.clientWidth;
            const surfaces = scene.measure();
            things = surfaces.things;
            // Keep the final pile on its floor if an accordion above it opens.
            const shift = floorY == null ? 0 : surfaces.floor - floorY;
            floorY = surfaces.floor;
            if (floorY != null) {
                Composite.add(world, Bodies.rectangle(width / 2, floorY + 500, width * 3, 1000,
                    { isStatic: true, friction: 0.7, collisionFilter: { category: EDGE } }));
            }
            const tall = document.body.offsetHeight;
            const side = x => Bodies.rectangle(x, tall / 2, 400, tall * 3, { isStatic: true, collisionFilter: { category: EDGE } });

            blocks = originals.map((original, i) => {
                const size = original.offsetWidth;
                const start = scene.place(i, original, size, width);
                const before = old[i]?.body;
                const x = Math.min(before?.position.x ?? start.x, width - size / 2);
                const y = before ? before.position.y + shift : start.y;
                const body = Bodies.rectangle(x, y, size, size, {
                    chamfer: { radius: size * 0.24 }, angle: before?.angle ?? start.angle,
                    restitution: RESTITUTION, friction: FRICTION, frictionStatic: 0.8, frictionAir: 0.01, density: 0.002,
                    collisionFilter: { category: BLOCK, mask: BLOCK | EDGE },
                });
                if (before) {
                    Body.setVelocity(body, before.velocity);
                    Body.setAngularVelocity(body, before.angularVelocity);
                    if (before.isStatic) Body.setStatic(body, true);
                }
                const el = old[i]?.el ?? loosen(original, i);
                el.style.width = el.style.height = `${size}px`;
                el.style.fontSize = getComputedStyle(original).fontSize;
                return { el, body, size, home: start, scale: old[i]?.scale ?? 1, free: old[i]?.free ?? false };
            });
            Composite.add(world, [side(-200), side(width + 200), ...things, ...blocks.map(block => block.body)]);
            scene.update(blocks);
        }

        function loosen(original, i) {
            const el = original.cloneNode(true);
            el.removeAttribute('style'); // the original's place in the tunnel
            el.classList.add('block-loose');
            el.addEventListener('pointerdown', event => drag(event, i));
            layer.append(el);
            return el;
        }

        function drag(event, i) {
            if (event.pointerType === 'touch' || event.button !== 0) return; // a finger scrolls the page
            event.preventDefault();
            const { el, body } = blocks[i];
            el.setPointerCapture(event.pointerId);
            const at = { x: event.pageX, y: event.pageY };
            grab = Constraint.create({
                pointA: at, bodyB: body, pointB: { x: at.x - body.position.x, y: at.y - body.position.y },
                length: 0, stiffness: 0.12, damping: 0.08,
            });
            Composite.add(world, grab);
            const move = e => {
                if (grab) grab.pointA = { x: e.pageX, y: e.pageY };
                wake();
            };
            el.addEventListener('pointermove', move);
            el.addEventListener('lostpointercapture', () => {
                if (grab) Composite.remove(world, grab);
                grab = null;
                el.removeEventListener('pointermove', move);
                wake();
            }, { once: true });
            wake();
        }

        function fall(block) {
            const { body, home } = block;
            const { x } = body.position;
            // A light wind spreads the blocks out, so they do not all land in one heap.
            if (body.speed > 1) body.force.x += body.mass * 0.0005 * clamp((home.lane - x) / 150, 1);
            const hits = Query.collides(body, things);
            // A block that starts inside something first has to get out of it.
            const solidNow = body.collisionFilter.mask & THING;
            body.collisionFilter.mask = BLOCK | EDGE | (solidNow || !hits.length ? THING : 0);

            // Roll outwards across the heading to avoid catching between letters.
            if (solidNow && hits.length && body.speed < 3) {
                const side = Math.sign(x - width / 2) || 1;
                Body.setVelocity(body, { x: side * 4, y: body.velocity.y });
            }
            if (body.speed > 2) {
                const turn = Math.atan2(Math.sin(body.angle), Math.cos(body.angle));
                Body.setAngularVelocity(body, body.angularVelocity * 0.94 - turn * 0.006);
            }
        }

        function step() {
            for (const block of blocks) {
                if (grab?.bodyB === block.body) {
                    const filter = block.body.collisionFilter;
                    filter.mask = BLOCK | EDGE | (filter.mask & INTRO);
                } else if (!scene.steer(block, engine)) fall(block);
                if (block.free) block.scale += (1 - block.scale) * 0.08;
            }
            Engine.update(engine, STEP);
        }

        function draw() {
            for (const { el, body, size, scale } of blocks) {
                el.style.transform = `translate3d(${body.position.x - size / 2}px, ${body.position.y - size / 2}px, 0) rotate(${body.angle}rad) scale(${scale})`;
                const opacity = scene.opacity(body, size);
                el.style.opacity = opacity;
                el.style.visibility = opacity === 0 ? 'hidden' : '';
            }
        }

        function somethingMoves() {
            if (grab) return true;
            const now = blocks.map(({ body }) => [body.position.x, body.position.y, body.angle * 60]);
            const changed = now.some((spot, i) => !seen[i] || spot.some((value, k) => Math.abs(value - seen[i][k]) > 1.5));
            if (changed) seen = now;
            return changed;
        }

        function tick(now) {
            const until = now - STEP;
            last = Math.max(last, now - 34); // after a slow frame, go on instead of racing
            for (; last <= until; last += STEP) step();
            draw();
            if (somethingMoves()) moved = now;
            // Rest when all is still, or when a block only trembles in a gap.
            const slow = !grab && blocks.every(({ body }) => body.speed < 3);
            const rest = !scene.busy?.() && (now - moved > 500 || (slow && now - stirred > 7000));
            frame = rest ? 0 : requestAnimationFrame(tick);
        }

        function wake() {
            stirred = moved = performance.now();
            if (frame) return;
            last = stirred;
            frame = requestAnimationFrame(tick);
        }

        build();
        step();
        draw();
        wake();
        // Scrolling through the middle of the page can leave both engines idle.
        function onScroll() {
            if (scene.update(blocks)) wake();
        }
        return { build, wake, onScroll };
    }

    // First playground: from the tunnel to the bottom of the demo.
    function heroScene(demo) {
        const intro = $('#try h2');
        const path = $('#tunnel-path'), TRIP = 32000; // milliseconds per rotation
        let ledges, rim, downloadY, introY, drift, demoEnd, sectionEnd;
        let atIntro = true, track = [];
        // On smaller screens keep the blocks in the tunnel until it reaches the header.
        let letGo = 24;
        const top = () => phone.matches || scrollY < letGo;
        const inView = el => pageBottom(el) > scrollY && pageTop(el) < scrollY + innerHeight;
        // A half-space at each end keeps even the first and last service clear of the laptops.
        const share = (i, time) => {
            const n = originals.length;
            return (0.5 + (i + 0.5 + n * time / TRIP) % n) / (n + 1);
        };

        function measureTrack() {
            const view = $('.tunnel').getScreenCTM(), length = path.getTotalLength();
            const stacked = pageTop($('.tunnel')) > pageTop($('.hero-text')) + 40;
            letGo = stacked ? Math.max(24, pageTop($('.tunnel')) - 90) : 24;
            track = Array.from({ length: 201 }, (_, i) => {
                const spot = path.getPointAtLength(length * i / 200).matrixTransform(view);
                return { x: spot.x + scrollX, y: spot.y + scrollY };
            });
        }

        function along(part) {
            const at = part * 200, from = track[Math.floor(at)], to = track[Math.ceil(at)], rest = at % 1;
            return { x: from.x + (to.x - from.x) * rest, y: from.y + (to.y - from.y) * rest };
        }

        function measureLedges() {
            const title = letters(intro, 2);
            downloadY = pageTop($('.get-buttons'));
            introY = pageTop(intro);
            demoEnd = pageBottom(demo);
            sectionEnd = pageBottom($('#try'));
            // On small screens the downloads can extend past both ends of the title.
            const overhang = title[0].left - $('.get-buttons .button').getBoundingClientRect().left;
            drift = 3 + Math.max(0, overhang) / 14;

            // The same-origin iframe has a short caption above the app until the tour starts.
            const box = demo.getBoundingClientRect();
            const frame = demo.contentDocument?.getElementById('frame');
            const caption = demo.contentDocument?.querySelector('.demo-intro');
            const idle = frame && caption?.offsetHeight > 0;
            const inside = el => ({
                left: box.left + el.offsetLeft, top: box.top + el.offsetTop,
                width: el.offsetWidth, height: el.offsetHeight,
            });
            rim = solid(idle ? inside(frame) : box, INTRO, 14);
            demo.style.background = idle ? 'transparent' : '';
            ledges = [
                ...all('.get-buttons .button, .hero-encryption').map(el => {
                    const rect = el.getBoundingClientRect();
                    return solid(rect, INTRO, Math.min(parseFloat(getComputedStyle(el).borderRadius), rect.height / 2));
                }),
                ...title.map(box => solid(box, INTRO)),
                ...(idle ? [solid(inside(caption), INTRO, 6)] : []),
                rim,
            ];
        }

        function bounce(block) {
            const { body, size } = block;
            body.collisionFilter.mask = BLOCK | EDGE | INTRO;
            body.restitution = 0.6;
            body.friction = 0.085;
            Body.setAngularVelocity(body, body.angularVelocity * 0.96 - Math.sin(body.angle) * 0.002);

            // Let the air carry some blocks back towards the lettering once
            // they've cleared the downloads. Leave the actual impact to Matter.
            const side = Math.sign(body.position.x - rim.position.x) || 1;
            if (body.position.y > downloadY && body.position.y < introY - size && body.velocity.y > 2) {
                body.force.x -= body.mass * (body.velocity.x + side * drift) * 0.00048;
            }

            // Give a slowing block a gentle push along the surface it landed on.
            // Once it tips past an edge, gravity and its remaining spin take over.
            if (body.speed > 4) return;
            const supported = Query.collides(body, ledges).some(({ bodyA, bodyB }) => {
                const surface = bodyA === body ? bodyB : bodyA;
                return body.position.y < surface.bounds.min.y;
            });
            if (supported) body.force.x += side * body.mass * 0.001;
        }

        return {
            measure() {
                measureTrack();
                measureLedges();
                return { things: ledges };
            },
            update(blocks) {
                if (top()) atIntro = true;
                else if (scrollY >= rim.bounds.min.y) atIntro = false;
                if (phone.matches) return inView($('.tunnel'));
                return top() || blocks.some(({ body }) => !body.isStatic);
            },
            // Fade as the top edge crosses the padding below the app.
            opacity(body, size) {
                if (body.isStatic) return 0;
                return fade((sectionEnd + size / 2 - body.position.y) / (sectionEnd - demoEnd));
            },
            place(i, original) {
                original.style.visibility = 'hidden';
                const part = share(i, 0);
                return {
                    ...along(part), order: i, part,
                    angle: parseFloat(getComputedStyle(original).getPropertyValue('--tilt')) * Math.PI / 180,
                };
            },
            busy: () => phone.matches ? inView($('.tunnel')) : top(),
            steer(block, engine) {
                const { body, home } = block;
                if (!top()) {
                    // Park each block once it has cleared the section. It can no
                    // longer bounce back into view or collide with the next one.
                    if (body.isStatic || body.position.y >= sectionEnd + block.size / 2) {
                        body.collisionFilter.mask = 0;
                        if (!body.isStatic) Body.setStatic(body, true);
                        return true;
                    }
                    if (!block.free) {
                        block.free = true;
                        Body.setVelocity(body, { x: (Math.random() - 0.5) * 5, y: 0 });
                        Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.08);
                    }
                    // Ease the descent near the bottom so the fade is visible.
                    body.frictionAir = 0.01 + 0.13 * fade((body.position.y - demoEnd + 320) / 320);
                    if (atIntro && body.position.y < rim.bounds.max.y + block.size / 2) {
                        bounce(block);
                        return true;
                    }
                    body.collisionFilter.mask = BLOCK | EDGE;
                    return true;
                }
                // At the top of the page each block glides back into the tunnel and on to Bob.
                const part = share(home.order, engine.timing.timestamp);
                Object.assign(home, along(part));
                body.frictionAir = 0.01;
                if (body.isStatic) {
                    Body.setStatic(body, false);
                    Body.setPosition(body, home);
                    Body.setAngle(body, home.angle);
                }
                // Wrap under the laptops, never across the headline or offscreen.
                if (!block.free && part < home.part) {
                    Body.setPosition(body, home);
                    Body.setVelocity(body, { x: 0, y: 0 });
                }
                block.free = false;
                home.part = part;
                const end = Math.min(part, 1 - part) * (originals.length + 1);
                block.scale = Math.min(1, 0.7 + end * 0.3);
                body.collisionFilter.mask = 0;
                body.force.y -= body.mass * engine.gravity.y * engine.gravity.scale;
                const turn = Math.atan2(Math.sin(home.angle - body.angle), Math.cos(home.angle - body.angle));
                Body.setVelocity(body, {
                    x: body.velocity.x * 0.88 + (home.x - body.position.x) * 0.012,
                    y: body.velocity.y * 0.88 + (home.y - body.position.y) * 0.012,
                });
                Body.setAngularVelocity(body, body.angularVelocity * 0.88 + turn * 0.012);
                return true;
            },
        };
    }

    // Drop the full set once the landing area above the footer is in view.
    function lastScene() {
        const section = $('.last-call');
        let start, floor, open = false;
        return {
            measure() {
                start = pageTop(section);
                floor = pageBottom(section);
                return {
                    floor,
                    things: [
                        ...letters(section.querySelector('h2')).map(box => solid(box)),
                        ...all('.last-call img, .last-call .button').map(el => solid(el.getBoundingClientRect())),
                    ],
                };
            },
            update() {
                const wasOpen = open;
                const bottom = scrollY + innerHeight;
                if (phone.matches || bottom <= start) open = false;
                else if (bottom >= floor - 1) open = true;
                return open || wasOpen;
            },
            place(i, original, size, width) {
                const order = i * 3 % originals.length;
                return {
                    x: width * (order + 0.7) / (originals.length + 0.4),
                    lane: width * (order + 0.5) / originals.length,
                    y: start - size * (0.5 + i * 0.4),
                    angle: (i % 2 ? 1 : -1) * (0.2 + i * 0.12),
                };
            },
            // Stagger their entrance without drawing over the questions above.
            opacity(body, size) {
                return open ? fade((body.position.y - start) / size + 0.35) : 0;
            },
            steer({ body, home }) {
                if (open) return false;
                Body.setPosition(body, home);
                Body.setAngle(body, home.angle);
                Body.setVelocity(body, { x: 0, y: 0 });
                Body.setAngularVelocity(body, 0);
                return true;
            },
        };
    }

    async function start() {
        await document.fonts.ready;
        await Promise.allSettled(originals.flatMap(el => el.getAnimations()).map(animation => animation.finished));
        const demo = $('.demo');
        const grounds = [playground(heroScene(demo)), playground(lastScene())];
        const onScroll = () => grounds.forEach(ground => ground.onScroll());
        addEventListener('scroll', onScroll, { passive: true });
        addEventListener('resize', onScroll);

        const dimensions = () => [
            document.body.offsetWidth, document.body.offsetHeight,
            demo.contentDocument?.querySelector('.demo-intro')?.offsetHeight,
        ].join('x');
        let size = dimensions(), timer = 0;
        const layout = new ResizeObserver(() => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                const now = dimensions();
                if (size !== now) grounds.forEach(ground => { ground.build(); ground.wake(); });
                size = now;
            }, 150);
        });
        // The lazy iframe can load after the page. Starting or restarting the tour
        // also changes the position of the first solid surface inside it.
        function watchDemo() {
            layout.disconnect();
            layout.observe(document.body);
            const caption = demo.contentDocument?.querySelector('.demo-intro');
            if (caption) layout.observe(caption);
        }
        demo.addEventListener('load', watchDemo);
        watchDemo();
    }

    if (document.readyState === 'complete') start();
    else addEventListener('load', start, { once: true });
})();
