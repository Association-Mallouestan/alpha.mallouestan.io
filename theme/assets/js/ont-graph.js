// const ONTOLOGY_CONFIG = {
//     // Palette de couleurs
//     colors: {
//         ink: '#1E201D',
//         charcoal: '#464A43',
//         linen: '#F6F3EC',
//         parchment: '#EDE8DC',
//         moss: '#4A6B53',
//         plum: '#8E3B63',
//         ochre: '#C87D55',
//         sentientFill: '#FBF7F8',
//         distantFill: '#FFFDF9',
//         edge: 'rgba(30, 32, 29, 0.22)',
//         edgeActive: 'rgba(142, 59, 99, 0.68)',
//         edgeMoss: 'rgba(74, 107, 83, 0.65)'
//     },

//     // Textes de l'interface et messages philosophiques (toasts & inspecteur)
//     messages: {
//         defaultInspector: 'Survolez un nœud ou glissez la bulle 404',
//         distantInspector: '404 · Objet sans conditions matérielles (glissez-moi)',
//         dragRejectToast: "Rejet ontologique : impossible de greffer cette page sans conditions matérielles !",
//         nodeClickFormat: (node) => `${node.label} : « ${node.note} »`,
//         nodeHoverFormat: (node) => `${node.label} — ${node.note}`,
//         toastDurationMs: 5200,
//         wishAttempts: [
//             "Conditions matérielles introuvables : la page retourne dans l'idéalisme.",
//             "Idéalisme détecté : aucun mycélium ni ruisseau n'alimente cette URL.",
//             "Échec de l'intrication : souhaiter très fort ne remplace pas l'humus.",
//             "Fenêtrage incompatible avec le réel : ce nœud reste hors-sol.",
//             "Rappel ontologique : l'idée d'une page n'équivaut pas à son existence matérielle.",
//             "Tentative d'incantation libérale repoussée par le bocage normand.",
//             "Aucune maisonnée, aucun four banal, aucune semence au bout de ce lien."
//         ]
//     },

//     // Le nœud distant / isolé (cluster hors-sol, ex: 404)
//     distantNode: {
//         id: '404',
//         label: '404',
//         sublabel: 'hors-sol',
//         caption: 'Cluster sans matérialité',
//         nx: 0.84,            // Position X normalisée (0 à 1) sur grand écran
//         ny: 0.23,            // Position Y normalisée (0 à 1) sur grand écran
//         compactNx: 0.80,     // Position X sur mobile
//         compactNy: 0.22,     // Position Y sur mobile
//         r: 34,               // Rayon du cercle principal
//         bubbleR: 72,         // Rayon de la frontière en pointillés du cluster
//         satellites: [        // Petits nœuds satellites dans la bulle isolée (modifiable / ajoutable)
//             { label: 'Souhait', angle: 0.65, speed: 0.005, distRatio: 0.66, r: 18 }
//         ]
//     },

//     // Nœuds matériels existants (nx, ny entre 0 et 1 ; sentient: true active le relief axiologique prune)
//     existingNodes: [
//         { id: 'branche',  label: 'Branche morte', nx: 0.13, ny: 0.23, r: 26, sentient: false, note: 'Nourrit le mycélium et abrite le lucane' },
//         { id: 'mulot',    label: 'Mulot',         nx: 0.30, ny: 0.19, r: 25, sentient: true,  note: 'Voisin sentient du bocage (relief axiologique)' },
//         { id: 'humidite', label: 'Humidité',      nx: 0.49, ny: 0.22, r: 26, sentient: false, note: 'Cycle hydrographique indispensable au vivant' },
//         { id: 'lucane',   label: 'Lucane',        nx: 0.65, ny: 0.31, r: 24, sentient: true,  note: 'Coléoptère sentient lié au bois mort' },
//         { id: 'arbre1',   label: 'Arbre',         nx: 0.23, ny: 0.38, r: 25, sentient: false, note: 'Échanges souterrains et canopée' },
//         { id: 'sol',      label: 'Sol',           nx: 0.40, ny: 0.40, r: 27, sentient: false, note: 'Socle vivant de toute subsistance' },
//         { id: 'mycelium', label: 'Mycélium',      nx: 0.12, ny: 0.51, r: 27, sentient: false, note: 'Réseau symbiotique souterrain' },
//         { id: 'chouette', label: 'Chouette',      nx: 0.54, ny: 0.48, r: 27, sentient: true,  note: 'Habitante nocturne de la géopolitique sauvage' },
//         { id: 'humus',    label: 'Humus',         nx: 0.28, ny: 0.58, r: 27, sentient: false, note: 'Matière fertile régénérée collectivement' },
//         { id: 'semences', label: 'Semences',      nx: 0.43, ny: 0.60, r: 25, sentient: false, note: 'Graines libres et reproductibles' },
//         { id: 'arbre2',   label: 'Arbre',         nx: 0.13, ny: 0.72, r: 23, sentient: false, note: 'Verger & forêt nourricière' },
//         { id: 'ruisseau', label: 'Ruisseau',      nx: 0.59, ny: 0.67, r: 27, sentient: false, note: 'Acteur politique et ressource commune' },
//         { id: 'ecureuil', label: 'Écureuil',      nx: 0.27, ny: 0.79, r: 26, sentient: true,  note: 'Acteur sentient disséminateur' },
//         { id: 'maison',   label: 'Maisonnée',     nx: 0.44, ny: 0.79, r: 28, sentient: false, note: 'Lieu de vie, de soin et de travail partagé' },
//         { id: 'four',     label: 'Four banal',    nx: 0.62, ny: 0.85, r: 25, sentient: false, note: 'Équipement thermique mutualisé' },
//         { id: 'humain',   label: 'Humain·e',      nx: 0.49, ny: 0.91, r: 26, sentient: true,  note: 'Un nœud parmi d’autres, jamais hors-sol' }
//     ],

//     // Liens entre les nœuds matériels (les paires dont un ID est absent sont ignorées sans erreur)
//     edges: [
//         ['branche', 'mulot'], ['branche', 'arbre1'], ['branche', 'mycelium'], ['branche', 'lucane'],
//         ['mulot', 'arbre1'], ['mulot', 'sol'], ['mulot', 'humidite'], ['mulot', 'humus'],
//         ['humidite', 'sol'], ['humidite', 'chouette'], ['humidite', 'lucane'], ['humidite', 'ruisseau'],
//         ['lucane', 'chouette'], ['lucane', 'arbre1'],
//         ['arbre1', 'sol'], ['arbre1', 'mycelium'], ['arbre1', 'humus'],
//         ['sol', 'humus'], ['sol', 'semences'], ['sol', 'chouette'], ['sol', 'ruisseau'],
//         ['mycelium', 'humus'], ['mycelium', 'arbre2'],
//         ['humus', 'arbre2'], ['humus', 'ecureuil'], ['humus', 'semences'],
//         ['arbre2', 'ecureuil'],
//         ['semences', 'ecureuil'], ['semences', 'maison'], ['semences', 'ruisseau'], ['semences', 'four'],
//         ['chouette', 'ruisseau'], ['chouette', 'semences'],
//         ['ecureuil', 'maison'],
//         ['ruisseau', 'maison'], ['ruisseau', 'humain'], ['ruisseau', 'four'],
//         ['maison', 'humain'], ['maison', 'four'],
//         ['four', 'humain']
//     ],

//     // Nœuds périphériques en pointillés suggérant l'ouverture du réel au-delà du fenêtrage
//     peripheralHints: [
//         { fromId: 'branche',  dx: -44, dy: -36, r: 16 },
//         { fromId: 'mycelium', dx: -46, dy:  24, r: 15 },
//         { fromId: 'ecureuil', dx: -38, dy:  44, r: 17 },
//         { fromId: 'humain',   dx:  54, dy:  28, r: 16 },
//         { fromId: 'lucane',   dx:  46, dy:  30, r: 15 }
//     ],

//     // Paramètres d'animation
//     animation: {
//         sapParticleCount: 28,
//         wishTendrilTargets: 3
//     }
// };

/**
 * ============================================================================
 * MOTEUR D'ANIMATION & INTERACTION (Aucune modification requise ci-dessous)
 * ============================================================================
 */
window.onload = function () {
    const canvas = document.getElementById('ontologyCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const wishBtn = document.getElementById('wishBtn');
    const statusToast = document.getElementById('statusToast');
    const statusText = document.getElementById('statusText');
    const statusDot = document.getElementById('statusDot');
    const inspectorLabel = document.getElementById('inspectorLabel');
    const inspectorDot = document.getElementById('inspectorDot');

    const { colors: COLORS, messages: MESSAGES } = ONTOLOGY_CONFIG;

    let msgIndex = 0;
    let toastTimer = null;

    function showStatusMessage(customMsg, accentColor = COLORS.plum) {
        const pool = MESSAGES.wishAttempts;
        const message = customMsg || (pool.length ? pool[msgIndex % pool.length] : '');
        if (!customMsg) msgIndex++;
        if (!statusToast || !statusText || !message) return;

        statusText.textContent = message;
        if (statusDot) statusDot.style.backgroundColor = accentColor;
        statusToast.classList.remove('toast-hidden');
        statusToast.classList.add('toast-enter');

        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            statusToast.classList.remove('toast-enter');
            statusToast.classList.add('toast-hidden');
        }, MESSAGES.toastDurationMs || 5200);
    }

    let width = 800;
    let height = 540;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Hydrate real material nodes from configuration
    const nodes = ONTOLOGY_CONFIG.existingNodes.map((n, idx) => ({
        ...n,
        x: 0,
        y: 0,
        anchorX: 0,
        anchorY: 0,
        vx: 0,
        vy: 0,
        phase: idx * 0.73,
        wobbleSeed: (idx % 5) * 1.17,
        highlight: 0
    }));

    const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

    // Safely resolve edges (ignores pairs referencing removed/renamed node IDs)
    const edges = ONTOLOGY_CONFIG.edges
        .filter(([a, b]) => nodeMap[a] && nodeMap[b])
        .map(([a, b]) => ({
            source: nodeMap[a],
            target: nodeMap[b]
        }));

    // Safely resolve peripheral fenêtrage hints
    const fenetrageHints = (ONTOLOGY_CONFIG.peripheralHints || [])
        .filter((h) => nodeMap[h.fromId])
        .map((h) => ({
            ...h,
            from: nodeMap[h.fromId]
        }));

    const sapParticles = edges.length
        ? Array.from({ length: ONTOLOGY_CONFIG.animation.sapParticleCount || 28 }, (_, i) => ({
              edgeIndex: i % edges.length,
              t: Math.random(),
              speed: 0.002 + Math.random() * 0.0028,
              size: 1.7 + Math.random() * 1.4
          }))
        : [];

    // Hydrate the distant / isolated node from configuration
    const distantCfg = ONTOLOGY_CONFIG.distantNode;
    const distantNode = {
        ...distantCfg,
        x: 0,
        y: 0,
        anchorX: 0,
        anchorY: 0,
        vx: 0,
        vy: 0,
        shake: 0,
        wishPulse: 0,
        satellites: (distantCfg.satellites || []).map((s) => ({ ...s }))
    };

    const sparks = [];
    const failedThreads = [];

    let hoveredNode = null;
    let draggedNode = null;
    let isDraggingDistant = false;

    function resizeCanvas() {
        const rect = canvas.parentElement.getBoundingClientRect();
        width = Math.max(300, rect.width);
        height = Math.max(320, rect.height);
        dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const isCompact = width < 520;
        const scaleFactor = isCompact ? 0.76 : width < 720 ? 0.88 : 1;

        nodes.forEach((n) => {
            const padX = isCompact ? 28 : 42;
            const padY = isCompact ? 46 : 48;
            const usableW = width - padX * 2;
            const usableH = height - padY * 1.65;

            n.anchorX = padX + n.nx * usableW * (isCompact ? 0.94 : 0.96);
            n.anchorY = padY + n.ny * usableH;
            n.scaledR = (n.r || 25) * scaleFactor;

            if (n.x === 0 && n.y === 0) {
                n.x = n.anchorX;
                n.y = n.anchorY;
            }
        });

        distantNode.anchorX = width * (isCompact ? (distantNode.compactNx ?? 0.80) : distantNode.nx);
        distantNode.anchorY = height * (isCompact ? (distantNode.compactNy ?? 0.22) : distantNode.ny);
        distantNode.scaledR = (distantNode.r || 34) * scaleFactor;
        distantNode.scaledBubbleR = (distantNode.bubbleR || 72) * (isCompact ? 0.78 : 1);

        if (!isDraggingDistant) {
            distantNode.x = distantNode.anchorX;
            distantNode.y = distantNode.anchorY;
        }
    }

    function spawnIdealismSparks(originX, originY, count = 16) {
        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
            const speed = 1.2 + Math.random() * 2.8;
            sparks.push({
                x: originX,
                y: originY,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                life: 1,
                decay: 0.018 + Math.random() * 0.018,
                size: 2 + Math.random() * 2.5,
                color: Math.random() > 0.45 ? COLORS.plum : COLORS.ochre
            });
        }
    }

    function triggerWishAttempt(fromDragRelease = false) {
        distantNode.shake = 14;
        distantNode.wishPulse = 1;

        const targetCount = ONTOLOGY_CONFIG.animation.wishTendrilTargets || 3;
        const nearest = [...nodes]
            .sort((a, b) => {
                const da = Math.hypot(a.x - distantNode.x, a.y - distantNode.y);
                const db = Math.hypot(b.x - distantNode.x, b.y - distantNode.y);
                return da - db;
            })
            .slice(0, targetCount);

        nearest.forEach((target) => {
            failedThreads.push({
                target,
                progress: 0,
                life: 1,
                snapped: false
            });
            const dx = target.x - distantNode.x;
            const dy = target.y - distantNode.y;
            const dist = Math.max(1, Math.hypot(dx, dy));
            target.vx += (dx / dist) * 1.8;
            target.vy += (dy / dist) * 1.8;
            target.highlight = 1;
        });

        spawnIdealismSparks(distantNode.x, distantNode.y, 18);
        showStatusMessage(fromDragRelease ? MESSAGES.dragRejectToast : null, COLORS.plum);
    }

    if (wishBtn) {
        wishBtn.addEventListener('click', () => triggerWishAttempt(false));
    }

    function getPointerPos(e) {
        const rect = canvas.getBoundingClientRect();
        const clientX = e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
        const clientY = e.touches && e.touches.length ? e.touches[0].clientY : e.clientY;
        return {
            x: clientX - rect.left,
            y: clientY - rect.top
        };
    }

    function findNodeAt(x, y) {
        if (Math.hypot(x - distantNode.x, y - distantNode.y) <= distantNode.scaledR + 14) {
            return distantNode;
        }
        for (let i = nodes.length - 1; i >= 0; i--) {
            const n = nodes[i];
            if (Math.hypot(x - n.x, y - n.y) <= (n.scaledR || n.r) + 6) {
                return n;
            }
        }
        return null;
    }

    function updateInspector(node) {
        if (!inspectorLabel) return;
        if (!node) {
            inspectorLabel.textContent = MESSAGES.defaultInspector;
            if (inspectorDot) inspectorDot.style.backgroundColor = COLORS.moss;
            return;
        }
        if (node === distantNode) {
            inspectorLabel.textContent = MESSAGES.distantInspector;
            if (inspectorDot) inspectorDot.style.backgroundColor = COLORS.ochre;
        } else {
            inspectorLabel.textContent = MESSAGES.nodeHoverFormat(node);
            if (inspectorDot) inspectorDot.style.backgroundColor = node.sentient ? COLORS.plum : COLORS.moss;
        }
    }

    function onPointerDown(e) {
        const pos = getPointerPos(e);
        const hit = findNodeAt(pos.x, pos.y);

        if (hit) {
            draggedNode = hit;
            if (hit === distantNode) {
                isDraggingDistant = true;
                canvas.style.cursor = 'grabbing';
            } else {
                hit.highlight = 1;
                canvas.style.cursor = 'grabbing';
                showStatusMessage(
                    MESSAGES.nodeClickFormat(hit),
                    hit.sentient ? COLORS.plum : COLORS.moss
                );
            }
        }
    }

    function onPointerMove(e) {
        const pos = getPointerPos(e);

        if (draggedNode) {
            if (e.cancelable) e.preventDefault();
            if (draggedNode === distantNode) {
                draggedNode.x = pos.x;
                draggedNode.y = pos.y;
                draggedNode.vx = 0;
                draggedNode.vy = 0;
            } else {
                draggedNode.x = draggedNode.anchorX + (pos.x - draggedNode.anchorX) * 0.45;
                draggedNode.y = draggedNode.anchorY + (pos.y - draggedNode.anchorY) * 0.45;
            }
            updateInspector(draggedNode);
            return;
        }

        const hit = findNodeAt(pos.x, pos.y);
        hoveredNode = hit;
        canvas.style.cursor = hit ? 'grab' : 'default';
        updateInspector(hit);
    }

    function onPointerUp() {
        if (draggedNode) {
            if (draggedNode === distantNode) {
                let minDist = Infinity;
                nodes.forEach((n) => {
                    const d = Math.hypot(n.x - distantNode.x, n.y - distantNode.y);
                    if (d < minDist) minDist = d;
                });

                triggerWishAttempt(minDist < 155);
                isDraggingDistant = false;
            }
            draggedNode = null;
            canvas.style.cursor = hoveredNode ? 'grab' : 'default';
        }
    }

    canvas.addEventListener('mousedown', onPointerDown);
    window.addEventListener('mousemove', onPointerMove, { passive: false });
    window.addEventListener('mouseup', onPointerUp);

    canvas.addEventListener('touchstart', onPointerDown, { passive: true });
    canvas.addEventListener('touchmove', onPointerMove, { passive: false });
    window.addEventListener('touchend', onPointerUp);

    function drawHandCircle(x, y, r, fillStyle, strokeStyle, lineWidth, isDashed = false, wobblePhase = 0) {
        ctx.save();
        ctx.beginPath();
        if (isDashed) ctx.setLineDash([5, 5]);

        const steps = 28;
        for (let i = 0; i <= steps; i++) {
            const theta = (i / steps) * Math.PI * 2;
            const jitter = Math.sin(theta * 3 + wobblePhase) * 0.9 + Math.cos(theta * 2 - wobblePhase) * 0.7;
            const rad = r + jitter;
            const px = x + Math.cos(theta) * rad;
            const py = y + Math.sin(theta) * rad;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();

        if (fillStyle) {
            ctx.fillStyle = fillStyle;
            ctx.fill();
        }
        if (strokeStyle) {
            ctx.strokeStyle = strokeStyle;
            ctx.lineWidth = lineWidth;
            ctx.stroke();
        }
        ctx.restore();
    }

    let time = 0;

    function animate() {
        time += 0.016;
        ctx.clearRect(0, 0, width, height);

        // 1. Physics of existing material nodes
        nodes.forEach((n) => {
            if (draggedNode !== n) {
                const breathX = Math.sin(time * 1.15 + n.phase) * 3.2;
                const breathY = Math.cos(time * 0.95 + n.phase * 1.3) * 3.2;
                n.vx += (n.anchorX + breathX - n.x) * 0.08;
                n.vy += (n.anchorY + breathY - n.y) * 0.08;
                n.vx *= 0.82;
                n.vy *= 0.82;
                n.x += n.vx;
                n.y += n.vy;
            }

            const isHovered = hoveredNode === n || draggedNode === n;
            n.highlight = isHovered
                ? Math.min(1, n.highlight + 0.12)
                : Math.max(0, n.highlight - 0.04);
        });

        // 2. Physics of the distant / isolated node
        if (!isDraggingDistant) {
            const floatX = Math.sin(time * 1.6) * 5.5;
            const floatY = Math.cos(time * 1.25) * 6.5;
            distantNode.vx += (distantNode.anchorX + floatX - distantNode.x) * 0.065;
            distantNode.vy += (distantNode.anchorY + floatY - distantNode.y) * 0.065;
            distantNode.vx *= 0.80;
            distantNode.vy *= 0.80;
            distantNode.x += distantNode.vx;
            distantNode.y += distantNode.vy;
        }

        distantNode.shake = distantNode.shake > 0.1 ? distantNode.shake * 0.88 : 0;
        if (distantNode.wishPulse > 0.01) distantNode.wishPulse *= 0.95;

        const dxShake = distantNode.shake ? (Math.random() - 0.5) * distantNode.shake : 0;
        const dyShake = distantNode.shake ? (Math.random() - 0.5) * distantNode.shake : 0;
        const distX = distantNode.x + dxShake;
        const distY = distantNode.y + dyShake;

        // 3. Peripheral fenêtrage hints
        if (fenetrageHints.length) {
            ctx.save();
            ctx.strokeStyle = 'rgba(30, 32, 29, 0.13)';
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1;
            fenetrageHints.forEach((h) => {
                const hx = h.from.x + h.dx;
                const hy = h.from.y + h.dy;
                ctx.beginPath();
                ctx.moveTo(h.from.x, h.from.y);
                ctx.lineTo(hx, hy);
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(hx, hy, h.r, 0, Math.PI * 2);
                ctx.stroke();
            });
            ctx.restore();
        }

        // 4. Real material edges
        edges.forEach((edge) => {
            const isConnectedToHover =
                hoveredNode && (edge.source === hoveredNode || edge.target === hoveredNode);
            const bothSentient = edge.source.sentient && edge.target.sentient;
            const touchesSentient = edge.source.sentient || edge.target.sentient;

            ctx.save();
            ctx.beginPath();
            ctx.moveTo(edge.source.x, edge.source.y);
            ctx.lineTo(edge.target.x, edge.target.y);

            if (isConnectedToHover) {
                ctx.strokeStyle = touchesSentient ? COLORS.edgeActive : COLORS.edgeMoss;
                ctx.lineWidth = 2.2;
            } else if (bothSentient) {
                ctx.strokeStyle = 'rgba(142, 59, 99, 0.34)';
                ctx.lineWidth = 1.35;
            } else {
                ctx.strokeStyle = COLORS.edge;
                ctx.lineWidth = 1.15;
            }
            ctx.stroke();
            ctx.restore();
        });

        // 5. Flowing sap particles
        sapParticles.forEach((p) => {
            p.t += p.speed;
            if (p.t >= 1) {
                p.t = 0;
                p.edgeIndex = Math.floor(Math.random() * edges.length);
            }
            const e = edges[p.edgeIndex];
            const px = e.source.x + (e.target.x - e.source.x) * p.t;
            const py = e.source.y + (e.target.y - e.source.y) * p.t;

            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, p.size, 0, Math.PI * 2);
            ctx.fillStyle = (e.source.sentient || e.target.sentient)
                ? 'rgba(142, 59, 99, 0.42)'
                : 'rgba(74, 107, 83, 0.45)';
            ctx.fill();
            ctx.restore();
        });

        // 6. Failed wishful tendrils
        for (let i = failedThreads.length - 1; i >= 0; i--) {
            const ft = failedThreads[i];
            if (!ft.snapped) {
                ft.progress += 0.055;
                if (ft.progress >= 0.78) {
                    ft.snapped = true;
                    spawnIdealismSparks(
                        distX + (ft.target.x - distX) * 0.76,
                        distY + (ft.target.y - distY) * 0.76,
                        7
                    );
                }
            } else {
                ft.life -= 0.045;
            }

            if (ft.life <= 0) {
                failedThreads.splice(i, 1);
                continue;
            }

            const endX = distX + (ft.target.x - distX) * Math.min(ft.progress, 0.78);
            const endY = distY + (ft.target.y - distY) * Math.min(ft.progress, 0.78);

            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([4, 4]);
            ctx.moveTo(distX, distY);
            const midX = (distX + endX) * 0.5 + Math.sin(time * 12 + i) * 10;
            const midY = (distY + endY) * 0.5 + Math.cos(time * 12 + i) * 10;
            ctx.quadraticCurveTo(midX, midY, endX, endY);
            ctx.strokeStyle = `rgba(200, 125, 85, ${ft.life * 0.85})`;
            ctx.lineWidth = 1.8;
            ctx.stroke();

            if (ft.snapped) {
                ctx.setLineDash([]);
                ctx.strokeStyle = `rgba(142, 59, 99, ${ft.life})`;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(endX - 4, endY - 4);
                ctx.lineTo(endX + 4, endY + 4);
                ctx.moveTo(endX + 4, endY - 4);
                ctx.lineTo(endX - 4, endY + 4);
                ctx.stroke();
            }
            ctx.restore();
        }

        if (isDraggingDistant) {
            nodes.forEach((n) => {
                const dist = Math.hypot(n.x - distX, n.y - distY);
                if (dist < 145) {
                    const alpha = (1 - dist / 145) * 0.65;
                    ctx.save();
                    ctx.beginPath();
                    ctx.setLineDash([3, 5]);
                    ctx.moveTo(distX, distY);
                    ctx.lineTo(n.x, n.y);
                    ctx.strokeStyle = `rgba(142, 59, 99, ${alpha})`;
                    ctx.lineWidth = 1.4;
                    ctx.stroke();
                    ctx.restore();
                }
            });
        }

        // 7. Draw existing material nodes
        nodes.forEach((n) => {
            const r = (n.scaledR || n.r) + n.highlight * 3;
            const isSentient = n.sentient;

            if (isSentient || n.highlight > 0.05) {
                ctx.save();
                ctx.beginPath();
                ctx.arc(n.x, n.y, r + 4.5, 0, Math.PI * 2);
                ctx.fillStyle = isSentient
                    ? `rgba(142, 59, 99, ${0.09 + n.highlight * 0.14})`
                    : `rgba(74, 107, 83, ${0.14 * n.highlight})`;
                ctx.fill();
                ctx.restore();
            }

            const fill = isSentient ? COLORS.sentientFill : COLORS.linen;
            const stroke = isSentient
                ? COLORS.plum
                : n.highlight > 0.2
                    ? COLORS.moss
                    : 'rgba(30, 32, 29, 0.72)';
            const strokeWidth = isSentient ? 2.15 : 1.35 + n.highlight * 0.7;

            drawHandCircle(n.x, n.y, r, fill, stroke, strokeWidth, false, n.wobbleSeed);

            ctx.save();
            const fontSize = width < 520 ? 13.5 : 16.5;
            ctx.font = `${isSentient ? '700' : '600'} ${fontSize}px Caveat, cursive`;
            ctx.fillStyle = isSentient ? COLORS.plum : COLORS.ink;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            const words = n.label.split(' ');
            if (words.length > 1) {
                ctx.fillText(words[0], n.x, n.y - fontSize * 0.36);
                ctx.fillText(words.slice(1).join(' '), n.x, n.y + fontSize * 0.42);
            } else {
                ctx.fillText(n.label, n.x, n.y + 1);
            }
            ctx.restore();
        });

        // 8. Draw the isolated / distant cluster & its satellites
        ctx.save();
        const bubbleR = distantNode.scaledBubbleR + distantNode.wishPulse * 10;

        ctx.beginPath();
        ctx.setLineDash([7, 6]);
        ctx.arc(distX, distY, bubbleR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(246, 243, 236, 0.55)';
        ctx.fill();
        ctx.strokeStyle = isDraggingDistant ? COLORS.plum : 'rgba(200, 125, 85, 0.75)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Satellites inside the isolated bubble
        distantNode.satellites.forEach((sat) => {
            sat.angle += sat.speed ?? 0.005;
            const satDist = bubbleR * (sat.distRatio ?? 0.66);
            const satX = distX + Math.cos(sat.angle) * satDist;
            const satY = distY + Math.sin(sat.angle) * satDist;

            ctx.beginPath();
            ctx.setLineDash([3, 3]);
            ctx.moveTo(distX, distY);
            ctx.lineTo(satX, satY);
            ctx.strokeStyle = 'rgba(142, 59, 99, 0.35)';
            ctx.lineWidth = 1.1;
            ctx.stroke();

            const baseSatR = sat.r || 18;
            const satR = width < 520 ? baseSatR * 0.78 : baseSatR;
            drawHandCircle(satX, satY, satR, 'rgba(246, 243, 236, 0.9)', 'rgba(142, 59, 99, 0.45)', 1.1, true, time);
            ctx.setLineDash([]);
            ctx.font = `600 ${width < 520 ? 11 : 13}px Caveat, cursive`;
            ctx.fillStyle = 'rgba(142, 59, 99, 0.75)';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(sat.label, satX, satY);
        });

        // Main distant node circle
        drawHandCircle(
            distX,
            distY,
            distantNode.scaledR,
            COLORS.distantFill,
            COLORS.plum,
            2.2,
            true,
            time * 1.5
        );

        ctx.setLineDash([]);
        ctx.font = `600 ${width < 520 ? 17 : 21}px Fraunces, Georgia, serif`;
        ctx.fillStyle = COLORS.plum;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
            distantNode.label,
            distX,
            distantNode.sublabel ? distY - (width < 520 ? 5 : 6) : distY
        );

        if (distantNode.sublabel) {
            ctx.font = `600 ${width < 520 ? 11.5 : 13.5}px Caveat, cursive`;
            ctx.fillStyle = COLORS.charcoal;
            ctx.fillText(distantNode.sublabel, distX, distY + (width < 520 ? 10 : 12));
        }

        if (distantNode.caption) {
            ctx.font = `500 ${width < 520 ? 10 : 11}px "Plus Jakarta Sans", sans-serif`;
            ctx.fillStyle = 'rgba(142, 59, 99, 0.85)';
            ctx.fillText(distantNode.caption, distX, distY + bubbleR + 14);
        }
        ctx.restore();

        // 9. Update & draw sparks
        for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            s.x += s.vx;
            s.y += s.vy;
            s.vx *= 0.95;
            s.vy *= 0.95;
            s.life -= s.decay;

            if (s.life <= 0) {
                sparks.splice(i, 1);
                continue;
            }

            ctx.save();
            ctx.globalAlpha = s.life;
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.size * s.life, 0, Math.PI * 2);
            ctx.fillStyle = s.color;
            ctx.fill();
            ctx.restore();
        }

        requestAnimationFrame(animate);
    }

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    animate();
};