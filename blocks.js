// The service blocks. They travel through the tunnel in the hero and drop as the visitor
// scrolls: over the downloads and demo, then past the feature tiles
// and down to "Connect services". Scrolling back to the top returns
// them to the tunnel. A second set drops into the last section. A mouse can throw them
// around. On a phone nothing falls: there the blocks only travel through the tunnel.
// Physics: Matter.js. With reduced motion the blocks just stay in the hero.
(() => {
    const originals = [...document.querySelectorAll('.hero .block')];
    if (!window.Matter || !originals.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const { Bodies, Body, Composite, Constraint, Engine, Events, Query } = Matter;
    const RESTITUTION = 0.3, FRICTION = 0.6;
    const STEP = 1000 / 120;
    const phone = matchMedia('(max-width: 640px), (max-height: 480px)');
    const BLOCK = 1, EDGE = 2, THING = 4, INTRO = 8;
    const $ = selector => document.querySelector(selector);
    const all = selector => [...document.querySelectorAll(selector)];
    const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
    const pageTop = el => el.getBoundingClientRect().top + scrollY;
    const pageBottom = el => el.getBoundingClientRect().bottom + scrollY;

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
                    left: cell.left - gap, width: cell.width + gap * 2, baseline: baseline + scrollY,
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

    /**
     * One playground with its own blocks.
     * scene.things()       page elements the blocks bump into, as { letters, boxes, tiles, ledges? }
     * scene.floor(old)     where the ground is now, in page pixels
     * scene.place(i)       where block i starts
     * scene.steer(block, engine)   true when the scene moves the block itself
     * scene.busy()         true while the scene keeps its blocks moving
     * scene.lane(part)     where across the page a block should drift while it falls
     */
    function playground(scene) {
        const engine = Engine.create({ gravity: { x: 0, y: 2.1 }, positionIterations: 8 });
        const world = engine.world;
        let blocks = [], things = [], tiles = [], ground, floorY = 0, width = 0;
        let grab = null, frame = 0, last = 0, stirred = 0, moved = 0, seen = [];

        function build() {
            const old = blocks;
            Composite.clear(world, false);
            grab = null;
            for (const { el } of tiles) el.style.rotate = '';
            width = document.documentElement.clientWidth;

            const found = scene.things();
            tiles = found.tiles.map(el => {
                const body = solid(el.getBoundingClientRect());
                return { el, body, x: body.position.x, half: el.offsetWidth / 2, lean: 0, speed: 0 };
            });
            things = [
                ...found.letters.map(box => solid(box)),
                ...found.boxes.map(el => solid(el.getBoundingClientRect())),
                ...tiles.map(tile => tile.body),
            ];

            floorY = scene.floor(old.length ? floorY : 0);
            ground = Bodies.rectangle(width / 2, floorY + 500, width * 3, 1000,
                { isStatic: true, friction: 0.7, collisionFilter: { category: EDGE } });
            const tall = document.body.offsetHeight;
            const side = x => Bodies.rectangle(x, tall / 2, 400, tall * 3, { isStatic: true, collisionFilter: { category: EDGE } });

            blocks = originals.map((original, i) => {
                const size = original.offsetWidth;
                const start = scene.place(i, original, size, width);
                const before = old[i]?.body;
                const body = Bodies.rectangle(
                    Math.min(before?.position.x ?? start.x, width - size / 2), before?.position.y ?? start.y, size, size, {
                        chamfer: { radius: size * 0.24 }, angle: before?.angle ?? start.angle,
                        restitution: RESTITUTION, friction: FRICTION, frictionStatic: 0.8, frictionAir: 0.01, density: 0.002,
                        collisionFilter: { category: BLOCK, mask: BLOCK | EDGE },
                    });
                if (before) {
                    Body.setVelocity(body, before.velocity);
                    Body.setAngularVelocity(body, before.angularVelocity);
                }
                const el = old[i]?.el ?? loosen(original, i);
                el.style.width = el.style.height = `${size}px`;
                el.style.fontSize = getComputedStyle(original).fontSize;
                return { el, body, size, home: start, slide: 0, pushes: 0, scale: old[i]?.scale ?? 1, free: old[i]?.free ?? false };
            });
            const order = [...blocks].sort((a, b) => a.home.x - b.home.x);
            order.forEach((block, i) => { block.lane = scene.lane((i + 0.5) / order.length); });
            Composite.add(world, [ground, side(-200), side(width + 200), ...things, ...(found.ledges ?? []), ...blocks.map(block => block.body)]);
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
            const { body, size } = block;
            const { x, y } = body.position;
            // A light wind spreads the blocks out, so they do not all land in one heap.
            if (body.speed > 1) body.force.x += body.mass * 0.0005 * clamp((block.lane - x) / 150, 1);
            // Left behind above the screen: drop straight through to catch up.
            const late = y < scrollY - size && y < scene.hurryAbove();
            const hits = late ? [] : Query.collides(body, things);
            // A block that starts inside something first has to get out of it.
            const solidNow = body.collisionFilter.mask & THING;
            body.collisionFilter.mask = BLOCK | EDGE | (!late && (solidNow || !hits.length) ? THING : 0);

            if (body.speed > 6) block.pushes = 0; // a new fall
            if (!solidNow || !hits.length) block.slide = 0;
            // Came to rest on something: slide off its nearer side, or give up and stay.
            else if (body.speed < 1.5 && block.pushes < 24) {
                block.pushes++;
                const thing = hits[0].bodyA === body ? hits[0].bodyB : hits[0].bodyA;
                block.slide ||= x < thing.position.x ? -1 : 1;
                Body.setVelocity(body, { x: block.slide * 3, y: body.velocity.y });
            }
            // In the air, turn slowly back towards upright.
            if (body.speed > 2) {
                const turn = Math.atan2(Math.sin(body.angle), Math.cos(body.angle));
                Body.setAngularVelocity(body, body.angularVelocity * 0.995 - turn * 0.001);
            }
        }

        // A hit makes a tile rock on its foot.
        Events.on(engine, 'collisionStart', ({ pairs }) => {
            for (const { bodyA, bodyB } of pairs) {
                const tile = tiles.find(({ body }) => body === bodyA || body === bodyB);
                const block = tile && blocks.find(({ body }) => body === bodyA || body === bodyB);
                if (!block || block.body.speed < 2) continue;
                const side = clamp((block.body.position.x - tile.x) / tile.half, 1);
                tile.speed += side * Math.min(block.body.speed, 22) / 22 * (block.size / 110) * 2.4;
            }
        });

        function rock(tile) {
            if (!tile.lean && !tile.speed) return;
            const seconds = STEP / 1000;
            tile.speed += (-tile.lean * 130 - tile.speed * 12) * seconds;
            tile.lean = clamp(tile.lean + tile.speed * seconds, 0.12);
            if (Math.abs(tile.lean) < 0.0005 && Math.abs(tile.speed) < 0.005) tile.lean = tile.speed = 0;
            Body.setAngle(tile.body, tile.lean);
        }

        function step() {
            for (const block of blocks) {
                if (grab?.bodyB === block.body) {
                    const filter = block.body.collisionFilter;
                    filter.mask = BLOCK | EDGE | (filter.mask & INTRO);
                } else if (!scene.steer(block, engine)) fall(block);
                if (block.free) block.scale += (1 - block.scale) * 0.08;
            }
            tiles.forEach(rock);
            Engine.update(engine, STEP);
        }

        function draw() {
            for (const { el, body, size, scale } of blocks) {
                el.style.transform = `translate3d(${body.position.x - size / 2}px, ${body.position.y - size / 2}px, 0) rotate(${body.angle}rad) scale(${scale})`;
                if (scene.opacity) {
                    const opacity = grab?.bodyB === body ? 1 : scene.opacity(body.position, size);
                    el.style.opacity = opacity;
                    el.style.visibility = opacity === 0 ? 'hidden' : '';
                }
            }
            for (const { el, lean } of tiles) el.style.rotate = lean ? `${lean}rad` : '';
        }

        function somethingMoves() {
            if (grab || tiles.some(tile => tile.lean || tile.speed)) return true;
            const now = blocks.map(({ body }) => [body.position.x, body.position.y, body.angle * 60]);
            const changed = now.some((spot, i) => !seen[i] || spot.some((value, k) => Math.abs(value - seen[i][k]) > 1.5));
            if (changed) seen = now;
            return changed;
        }

        function tick(now) {
            floorY = scene.floor(floorY);
            Body.setPosition(ground, { x: width / 2, y: floorY + 500 });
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
        return { build, wake };
    }

    // First playground: from the hero to the headline after the tiles.
    function heroScene(demo) {
        const intro = $('#try h2'), big = $('#services h2'), landing = $('#get h2');
        const path = $('#tunnel-path'), TRIP = 32000; // milliseconds per rotation
        let ledges, rim, downloadY, introY, drift, servicesY;
        let atIntro = true;
        let thingsEnd = 0, landingY = 0, left = 0, right = 0, track = [], captions = [];
        // On smaller screens keep the blocks in the tunnel until it reaches the header.
        let stacked = false, letGo = 24;
        const top = () => phone.matches || scrollY < letGo;
        const inView = el => pageBottom(el) > scrollY && pageTop(el) < scrollY + innerHeight;
        // A half-space at each end keeps even the first and last service clear of the laptops.
        const share = (i, time) => {
            const n = originals.length;
            return (0.5 + (i + 0.5 + n * time / TRIP) % n) / (n + 1);
        };

        function measure() {
            // Cache page coordinates here, so animation frames never have to measure the text.
            captions = all('#services .section-label, #get h2, #get .lead, .alternatives, .tiles b, .tiles b + span, .file-note').map(el => {
                const { left, right, top, bottom } = el.getBoundingClientRect();
                return { left, right, top: top + scrollY, bottom: bottom + scrollY };
            });
            const view = $('.tunnel').getScreenCTM(), length = path.getTotalLength();
            stacked = pageTop($('.tunnel')) > pageTop($('.hero-text')) + 40;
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
            servicesY = pageTop($('#services'));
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
            // Fade before even the corner of a rotating block reaches a logo or caption.
            opacity({ x, y }, size) {
                if (y < captions[0].top - size - 28) return 1;
                let distance = Infinity;
                for (const box of captions) {
                    distance = Math.min(distance, Math.max(box.left - x, x - box.right, box.top - y, y - box.bottom));
                }
                return Math.max(0, Math.min(1, (distance - size * Math.SQRT1_2) / 28));
            },
            things() {
                measure();
                measureLedges();
                // Leave breathing room between the moving blocks and the headline ink.
                const gap = 16;
                const target = letters(landing, gap);
                landingY = Math.max(...target.map(letter => letter.baseline));
                left = Math.min(...target.map(letter => letter.left));
                right = Math.max(...target.map(letter => letter.left + letter.width));
                thingsEnd = pageBottom(big);
                return {
                    ledges,
                    letters: [...letters($('h1')), ...letters(big, gap), ...target],
                    boxes: all('.laptop'),
                    tiles: all('.tiles .tile'),
                };
            },
            // Keep the viewport floor below the demo so a block can fall off either side.
            floor(old) {
                if (top()) atIntro = true;
                else if (scrollY >= rim.bounds.min.y) atIntro = false;
                const edge = Math.max(servicesY, scrollY + innerHeight);
                const now = !stacked && edge > thingsEnd ? landingY : Math.min(edge, landingY);
                return top() ? now : Math.max(old, now);
            },
            place(i, original) {
                original.style.visibility = 'hidden';
                const part = share(i, 0);
                return {
                    ...along(part), order: i, part,
                    angle: parseFloat(getComputedStyle(original).getPropertyValue('--tilt')) * Math.PI / 180,
                };
            },
            lane: part => left + (right - left) * part,
            busy: () => phone.matches ? inView($('.tunnel')) : top(),
            hurryAbove: () => pageBottom($('#services')),
            steer(block, engine) {
                const { body, home } = block;
                if (!top()) {
                    if (!block.free) {
                        block.free = true;
                        Body.setVelocity(body, { x: (Math.random() - 0.5) * 5, y: 0 });
                        Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.08);
                    }
                    if (atIntro && body.position.y < rim.bounds.max.y + block.size / 2) {
                        bounce(block);
                        return true;
                    }
                    body.restitution = RESTITUTION;
                    body.friction = FRICTION;
                    return false;
                }
                // At the top of the page each block glides back into the tunnel and on to Bob.
                const part = share(home.order, engine.timing.timestamp);
                Object.assign(home, along(part));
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

    // Second playground: a pile in the last section, dropped when it comes into view.
    function lastScene() {
        const section = $('.last-call');
        const order = originals.map((_, i) => i * 3 % originals.length);
        let open = false;
        return {
            things: () => ({ letters: letters(section.querySelector('h2')), boxes: [...section.querySelectorAll('img, .button')], tiles: [] }),
            floor: () => pageBottom(section),
            place: (i, original, size, width) => ({
                x: width * (order[i] + 0.7) / (originals.length + 0.4),
                y: pageTop(section) - size * (0.8 + i * 0.55),
                angle: (i % 2 ? 1 : -1) * (0.2 + i * 0.12),
            }),
            lane: part => document.documentElement.clientWidth * part,
            hurryAbove: () => 0,
            steer(block) {
                if (!phone.matches && !open && scrollY + innerHeight > pageTop(section) + 220) open = true;
                block.el.style.visibility = open ? '' : 'hidden';
                if (open) return false;
                Body.setPosition(block.body, block.home);
                Body.setVelocity(block.body, { x: 0, y: 0 });
                return true;
            },
        };
    }

    async function start() {
        await document.fonts.ready;
        await Promise.allSettled(originals.flatMap(el => el.getAnimations()).map(animation => animation.finished));
        const demo = $('.demo');
        const grounds = [playground(heroScene(demo)), playground(lastScene())];
        addEventListener('scroll', () => grounds.forEach(ground => ground.wake()), { passive: true });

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
