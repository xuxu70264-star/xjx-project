/**
 * Fuzzy 2048 - 物理逻辑 + 音效系统版 (v6.0)
 * 1. 增加 Audio 预加载与高频播放逻辑
 * 2. 保持 5.0 版本的稳定移动与防重叠逻辑
 * 3. 优化音效触发时机：滑动声音 vs 合并声音
 */

// --- 1. 音效系统配置 ---
const gameSounds = {
    slide: new Audio('sounds/sound-1.mp3'), // 移动音效
    merge: new Audio('sounds/sound-2.mp3')  // 合并音效
};

/**
 * 高频音效播放器
 * @param {string} type - 'slide' 或 'merge'
 */
function playSFX(type) {
    const sound = gameSounds[type];
    if (sound) {
        // 使用 cloneNode 确保多重音效可以重叠播放（高频触发不卡顿）
        const sfx = sound.cloneNode();
        sfx.volume = 0.5; // 设置默认音量为 0.5
        sfx.play().catch(err => {
            // 处理浏览器自动播放限制
            console.warn("音效播放被拦截，请先点击页面进行交互", err);
        });
    }
}

// --- 2. 游戏数据配置 ---
const animalEvolution = {
    2:    { emoji: "🐥", color: "rgba(100, 80, 60, 0.5)" },
    4:    { emoji: "🐹", color: "rgba(80, 50, 45, 0.5)" },
    8:    { emoji: "🐱", color: "rgba(50, 60, 85, 0.5)" },
    16:   { emoji: "🐰", color: "rgba(80, 45, 80, 0.5)" },
    32:   { emoji: "🐻", color: "rgba(90, 65, 55, 0.5)" },
    64:   { emoji: "🐼", color: "rgba(100, 40, 60, 0.5)" },
    128:  { emoji: "🦊", color: "rgba(90, 40, 80, 0.5)" },
    256:  { emoji: "🦄", color: "rgba(70, 40, 110, 0.5)" },
    512:  { emoji: "🦭", color: "rgba(40, 60, 90, 0.5)" },
    1024: { emoji: "🦁", color: "rgba(95, 65, 45, 0.5)" },
    2048: { emoji: "👑", color: "rgba(75, 35, 95, 0.5)" }
};

let tiles = []; 
let score = 0;
let bestScore = parseInt(localStorage.getItem('fuzzy2048_best')) || 0;
let tileIdCounter = 0;
let activeMode = 'PLAY';
let selection = [];
let isAnimating = false;

const gridContainer = document.getElementById('game-grid');
const scoreEl = document.getElementById('current-score');
const bestScoreEl = document.getElementById('best-score');

// --- 3. 游戏核心逻辑 ---

function initGame() {
    gridContainer.innerHTML = '';
    tiles = [];
    score = 0;
    isAnimating = false;
    bestScoreEl.innerText = bestScore.toLocaleString();
    updateScore(0);
    addRandomTile();
    addRandomTile();
    resetSkillUI();
}

function addRandomTile() {
    const occupiedMap = Array(4).fill().map(() => Array(4).fill(false));
    tiles.forEach(t => { if (!t.toRemove) occupiedMap[t.r][t.c] = true; });

    const emptyPositions = [];
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
            if (!occupiedMap[r][c]) emptyPositions.push({ r, c });
        }
    }

    if (emptyPositions.length > 0) {
        const pos = emptyPositions[Math.floor(Math.random() * emptyPositions.length)];
        tiles.push({
            id: tileIdCounter++,
            value: Math.random() < 0.9 ? 2 : 4,
            r: pos.r, c: pos.c,
            merged: false, isNew: true
        });
        render();
    }
}

/**
 * 核心移动函数
 */
function move(direction) {
    if (activeMode !== 'PLAY' || isAnimating) return;

    const vectors = {
        up:    { dr: -1, dc: 0 },
        down:  { dr: 1,  dc: 0 },
        left:  { dr: 0,  dc: -1 },
        right: { dr: 0,  dc: 1 }
    };
    const v = vectors[direction];
    let moved = false;
    let anyMerged = false; // 用于判定播放哪种声音

    isAnimating = true;

    tiles.forEach(t => {
        t.merged = false;
        t.isNew = false;
        t.toRemove = false;
    });

    const sortedTiles = [...tiles].sort((a, b) => {
        if (v.dr !== 0) return v.dr === 1 ? b.r - a.r : a.r - b.r;
        if (v.dc !== 0) return v.dc === 1 ? b.c - a.c : a.c - b.c;
        return 0;
    });

    sortedTiles.forEach(tile => {
        let { farthest, next } = findFarthestPosition(tile, v);

        if (next) {
            const targetTile = tiles.find(t => t.r === next.r && t.c === next.c && !t.toRemove);
            if (targetTile && targetTile.value === tile.value && !targetTile.merged) {
                // 合并逻辑
                tile.r = targetTile.r;
                tile.c = targetTile.c;
                tile.value *= 2;
                tile.merged = true;
                anyMerged = true; // 记录发生过合并
                updateScore(tile.value);
                
                targetTile.toRemove = true;
                moved = true;
                return;
            }
        }

        if (tile.r !== farthest.r || tile.c !== farthest.c) {
            tile.r = farthest.r;
            tile.c = farthest.c;
            moved = true;
        }
    });

    if (moved) {
        // --- 音效触发：合并声音优先级高于滑动声音 ---
        if (anyMerged) {
            playSFX('merge');
        } else {
            playSFX('slide');
        }

        render(); 
        setTimeout(() => {
            tiles = tiles.filter(t => !t.toRemove);
            addRandomTile();
            checkGameOver();
            isAnimating = false;
            render(); 
        }, 210); 
    } else {
        isAnimating = false;
    }
}

function findFarthestPosition(tile, vector) {
    let previous;
    let current = { r: tile.r, c: tile.c };
    do {
        previous = current;
        current = { r: previous.r + vector.dr, c: previous.c + vector.dc };
    } while (
        current.r >= 0 && current.r < 4 && 
        current.c >= 0 && current.c < 4 && 
        !tiles.some(t => t.r === current.r && t.c === current.c && !t.toRemove)
    );
    return { farthest: previous, next: current };
}

// --- 4. 渲染与 UI 系统 ---

function render() {
    const activeIds = new Set();
    tiles.forEach(tile => {
        let el = document.getElementById(`tile-${tile.id}`);
        if (!el) {
            el = document.createElement('div');
            el.id = `tile-${tile.id}`;
            el.className = 'tile';
            el.onclick = () => handleTileClick(tile);
            gridContainer.appendChild(el);
        }

        const data = animalEvolution[tile.value] || { emoji: "⭐", color: "#333" };
        const tx = tile.c * 92; 
        const ty = tile.r * 92;

        el.style.setProperty('--tx', `${tx}px`);
        el.style.setProperty('--ty', `${ty}px`);
        el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
        el.style.backgroundColor = data.color;
        el.style.opacity = tile.toRemove ? '0' : '1';
        el.style.zIndex = tile.merged ? '10' : '2';

        el.innerHTML = `
            <div style="font-size: 34px;">${data.emoji}</div>
            <div style="font-size: 13px; margin-top:2px; font-weight:700; color: ${tile.value <= 4 ? 'var(--neon-yellow)' : 'white'}">${tile.value}</div>
        `;

        el.classList.remove('tile-merged', 'tile-new');
        if (tile.merged) {
            void el.offsetWidth;
            el.classList.add('tile-merged');
        } else if (tile.isNew) {
            el.classList.add('tile-new');
        }
        activeIds.add(el.id);
    });

    Array.from(gridContainer.querySelectorAll('.tile')).forEach(el => {
        if (!activeIds.has(el.id)) el.remove();
    });
}

function updateScore(amount) {
    score += amount;
    scoreEl.innerText = score.toLocaleString();
    if (score > bestScore) {
        bestScore = score;
        bestScoreEl.innerText = bestScore.toLocaleString();
        localStorage.setItem('fuzzy2048_best', bestScore);
    }
}

function handleTileClick(tile) {
    if (activeMode === 'DESTROY') {
        tiles = tiles.filter(t => t.id !== tile.id);
        playSFX('slide'); // 消除时可以复用滑动音效
        render();
        resetSkillUI();
    } else if (activeMode === 'SWAP') {
        selection.push(tile);
        document.getElementById(`tile-${tile.id}`).style.boxShadow = "0 0 25px var(--neon-cyan)";
        if (selection.length === 2) {
            const [t1, t2] = selection;
            const tr = t1.r, tc = t1.c;
            t1.r = t2.r; t1.c = t2.c;
            t2.r = tr; t2.c = tc;
            playSFX('slide');
            render();
            setTimeout(resetSkillUI, 300);
        }
    }
}

function resetSkillUI() {
    activeMode = 'PLAY';
    selection = [];
    document.querySelectorAll('.btn-skill').forEach(b => b.classList.remove('skill-active'));
}

function checkGameOver() {
    if (tiles.length < 16) return;
    for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
            const t = tiles.find(x => x.r === r && x.c === c);
            const directions = [[0, 1], [1, 0]];
            for (let [dr, dc] of directions) {
                const nt = tiles.find(x => x.r === r + dr && x.c === c + dc);
                if (nt && nt.value === t.value) return;
            }
        }
    }
}

// --- 5. 事件绑定 ---

document.getElementById('btn-new-game').onclick = initGame;
document.getElementById('btn-destroy').onclick = () => {
    resetSkillUI();
    activeMode = 'DESTROY';
    document.getElementById('btn-destroy').classList.add('skill-active');
};
document.getElementById('btn-swap').onclick = () => {
    resetSkillUI();
    activeMode = 'SWAP';
    document.getElementById('btn-swap').classList.add('skill-active');
};

window.addEventListener('keydown', e => {
    const map = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right', w:'up', s:'down', a:'left', d:'right' };
    if (map[e.key]) {
        e.preventDefault();
        move(map[e.key]);
    }
});

initGame();