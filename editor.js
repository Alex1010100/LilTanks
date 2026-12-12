// Редактор уровней для Lil Tanks. Лежит рядом с game.js.
import { FMScene, ENEMY_STATS } from './LilTanks.js';

const TILE = 50;
const TOP = 46;      // высота верхней панели
const BOTTOM = 60;   // высота панели инструментов

// tex: спрайт из игры, масштаб врагов берётся из ENEMY_STATS
const TOOLS = [
    { id: 'wall',     tex: 'wall',           scale: 1,   name: 'Стена' },
    { id: 'erase',    text: '✕',                         name: 'Ластик' },
    { id: 'player',   tex: 'player',         scale: 0.8, name: 'Игрок' },
    { id: 'skeleton', tex: 'enemy_skeleton', scale: ENEMY_STATS.skeleton.scale, name: 'Скелет' },
    { id: 'splitter', tex: 'enemy_splitter', scale: ENEMY_STATS.splitter.scale,   name: 'Сплиттер' },
    { id: 'shooter',  tex: 'enemy_shooter',  scale: ENEMY_STATS.shooter.scale,   name: 'Шутер' },
    { id: 'tanker',   tex: 'enemy_tanker',   scale: ENEMY_STATS.tanker.scale, name: 'Танкер' },
    { id: 'turret',   tex: 'enemy_turret',   scale: ENEMY_STATS.turret.scale,   name: 'Турель' }
];

function isFlatRow(value) {
    return Array.isArray(value) && value.every(v => v === null || ['number', 'boolean', 'string'].includes(typeof v));
}

// JSON для levels.json: строки карты остаются целыми строками, остальное форматируется компактно
function toFileText(value, pad = '') {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (isFlatRow(value)) return JSON.stringify(value);

    const line = JSON.stringify(value);
    if (line.length <= 90) return line;

    const inner = pad + '  ';
    const isArray = Array.isArray(value);
    const items = isArray
        ? value.map(v => inner + toFileText(v, inner))
        : Object.entries(value).map(([k, v]) => inner + JSON.stringify(k) + ': ' + toFileText(v, inner));

    return (isArray ? '[' : '{') + '\n' + items.join(',\n') + '\n' + pad + (isArray ? ']' : '}');
}

export class LevelEditor extends Phaser.Scene {
    constructor() {
        super({ key: 'LevelEditor' });
    }

    init(data) {
        this.index = (data.level || 1) - 1;
    }

    preload() {
        this.load.json('levels', 'levels.json');
    }

    create() {
        // Те же самые спрайты, что рисует игра
        FMScene.prototype.createTextures.call(this);

        this.cameras.main.setBackgroundColor('#14171b');
        this.world = this.add.container(0, 0); // карта
        this.ui = this.add.container(0, 0);    // кнопки и джойстик

        this.mainCam = this.cameras.main;
        this.uiCam = this.cameras.add(0, 0, this.scale.width, this.scale.height);
        // каждая камера видит только своё
        this.ui.cameraFilter |= this.mainCam.id;
        this.world.cameraFilter |= this.uiCam.id;
        this.mainCam.setZoom(0.6);

        this.tool = 'wall';
        this.history = [];
        this.paintId = null;
        this.joy = { id: null, dx: 0, dy: 0 };
        this.overlay = null;

        // Все уровни из levels.json. Правки живут в памяти, пока открыта страница
        this.store = JSON.parse(JSON.stringify(this.cache.json.get('levels')));
        this.index = Math.min(this.index, this.store.levels.length - 1);
        this.level = this.fromGame(this.store.levels[this.index]);

        this.buildUI();
        this.redraw();
        this.centerOnPlayer();

        this.input.addPointer(2);
        this.input.on('pointerdown', this.onDown, this);
        this.input.on('pointermove', this.onMove, this);
        this.input.on('pointerup', this.onUp, this);
        this.input.on('pointerupoutside', this.onUp, this);

        const onResize = (size) => {
            this.uiCam.setSize(size.width, size.height);
            this.buildUI();
        };
        this.scale.on('resize', onResize);
        this.events.once('shutdown', () => {
            this.scale.off('resize', onResize);
            this.closeOverlay();
        });
    }

    //--Данные уровня--
    // enemies: по одному врагу на клетку. group связывает врагов из одной записи со script
    emptyLevel(w, h) {
        const map = Array.from({ length: h }, (_, y) =>
            Array.from({ length: w }, (_, x) =>
                (x === 0 || y === 0 || x === w - 1 || y === h - 1) ? 1 : 0
            )
        );
        return { player: { x: 2, y: 2 }, map, enemies: [], triggers: [], levers: [] };
    }

    cellsOf(data) {
        const xs = [].concat(data.x);
        const ys = [].concat(data.y);
        return Array.from(
            { length: Math.max(xs.length, ys.length) },
            (_, i) => ({ x: xs[i] ?? xs[0], y: ys[i] ?? ys[0] })
        );
    }

    // Объект уровня из игры -> формат редактора
    fromGame(src) {
        const ok = src && src.player && Array.isArray(src.map) &&
            src.map.length > 2 && src.map.every(r => Array.isArray(r) && r.length === src.map[0].length);
        if (!ok) throw new Error('это не похоже на объект уровня');

        const enemies = [];
        [].concat(src.enemies || []).forEach((entry, i) => {
            for (const { x, y } of this.cellsOf(entry)) {
                const enemy = { type: entry.type, x, y };
                if (entry.script) {
                    enemy.script = entry.script;
                    enemy.group = i;
                }
                enemies.push(enemy);
            }
        });

        return {
            player: { ...src.player },
            map: src.map.map(r => r.map(v => v === 1 ? 1 : 0)),
            enemies,
            triggers: src.triggers || [],
            levers: src.levers || []
        };
    }

    // Формат редактора -> объект уровня для levels.json
    toGame(L) {
        const enemies = [];
        const groups = new Map();

        for (const e of L.enemies) {
            if (!e.script) {
                enemies.push({ type: e.type, x: e.x, y: e.y });
                continue;
            }
            if (!groups.has(e.group)) {
                const entry = { type: e.type, x: [], y: [], script: e.script };
                groups.set(e.group, entry);
                enemies.push(entry);
            }
            groups.get(e.group).x.push(e.x);
            groups.get(e.group).y.push(e.y);
        }

        return { player: L.player, map: L.map, enemies, triggers: L.triggers, levers: L.levers };
    }

    //--Изменения и отмена--
    // Кладём правки в кэш Phaser: кнопка "Играть" сразу их видит. Файл не меняется
    sync() {
        this.store.levels[this.index] = this.toGame(this.level);
        this.cache.json.add('levels', this.store);
    }

    openLevel(i) {
        const count = this.store.levels.length;
        this.index = (i + count) % count;
        this.level = this.fromGame(this.store.levels[this.index]);
        this.history = [];
        this.buildUI();
        this.redraw();
        this.centerOnPlayer();
    }

    addLevel(level) {
        this.store.levels.push(level);
        this.openLevel(this.store.levels.length - 1);
        this.sync();
    }

    deleteLevel() {
        if (this.store.levels.length < 2) return;
        this.store.levels.splice(this.index, 1);
        this.openLevel(Math.min(this.index, this.store.levels.length - 1));
        this.sync();
    }

    play() {
        this.scene.start('FMScene', { level: this.index + 1 });
    }

    pushHistory() {
        this.history.push(JSON.stringify(this.level));
        if (this.history.length > 50) this.history.shift();
    }

    undo() {
        if (!this.history.length) return;
        this.level = JSON.parse(this.history.pop());
        this.redraw();
        this.sync();
    }

    setLevel(level) {
        this.pushHistory();
        this.level = level;
        this.redraw();
        this.centerOnPlayer();
        this.sync();
    }

    //--Редактирование--
    // Возвращает true, если что-то изменилось
    applyTool(x, y) {
        const L = this.level;
        if (L.map[y]?.[x] === undefined) return false;

        const index = L.enemies.findIndex(e => e.x === x && e.y === y);
        const isPlayer = L.player.x === x && L.player.y === y;
        const removeEnemy = () => {
            if (index >= 0) L.enemies.splice(index, 1);
        };

        if (this.tool === 'wall') {
            if (isPlayer || L.map[y][x] === 1) return false;
            L.map[y][x] = 1;
            removeEnemy();
        } else if (this.tool === 'erase') {
            if (L.map[y][x] === 0 && index < 0) return false;
            L.map[y][x] = 0;
            removeEnemy();
        } else if (this.tool === 'player') {
            if (isPlayer) return false;
            const old = { ...L.player };
            L.player = { x, y };
            L.map[y][x] = 0;
            removeEnemy();
            this.drawCell(old.x, old.y);
        } else {
            if (isPlayer || (index >= 0 && L.enemies[index].type === this.tool)) return false;
            removeEnemy();
            L.map[y][x] = 0;
            L.enemies.push({ type: this.tool, x, y });
        }

        this.drawCell(x, y);
        return true;
    }

    resizeMap(w, h) {
        w = Phaser.Math.Clamp(Math.round(w) || 20, 5, 80);
        h = Phaser.Math.Clamp(Math.round(h) || 20, 5, 80);

        const old = this.level;
        const next = this.emptyLevel(w, h);

        // Переносим внутреннюю часть, рамка строится заново
        for (let y = 1; y < Math.min(h, old.map.length) - 1; y++) {
            for (let x = 1; x < Math.min(w, old.map[0].length) - 1; x++) {
                next.map[y][x] = old.map[y][x];
            }
        }

        next.player = {
            x: Math.min(old.player.x, w - 2),
            y: Math.min(old.player.y, h - 2)
        };
        next.map[next.player.y][next.player.x] = 0;
        next.enemies = old.enemies.filter(e => e.x < w - 1 && e.y < h - 1);
        next.triggers = old.triggers;
        next.levers = old.levers;

        this.setLevel(next);
    }

    //--Отрисовка--
    addSprite(x, y, key, scale = 1) {
        const img = this.add.image((x + 0.5) * TILE, (y + 0.5) * TILE, key).setScale(scale);
        this.world.add(img);
        return img;
    }

    redraw() {
        this.world.removeAll(true); // true = уничтожить
        this.cells = new Map();

        const h = this.level.map.length;
        const w = this.level.map[0].length;

        const grid = this.add.graphics();
        grid.lineStyle(2, 0x2c323a, 1);
        for (let x = 0; x <= w; x++) grid.lineBetween(x * TILE, 0, x * TILE, h * TILE);
        for (let y = 0; y <= h; y++) grid.lineBetween(0, y * TILE, w * TILE, y * TILE);
        this.world.add(grid);

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) this.drawCell(x, y);
        }

        // Триггеры и рычаги из импорта: только показываем, при экспорте они сохраняются
        for (const data of this.level.triggers) {
            for (const { x, y } of this.cellsOf(data)) {
                const box = this.add.rectangle(
                    (x + 0.5) * TILE, (y + 0.5) * TILE, TILE, TILE, 0xffff00, 0.3
                );
                this.world.add(box);
            }
        }
        for (const data of this.level.levers) {
            for (const { x, y } of this.cellsOf(data)) {
                this.addSprite(x, y, 'lever');
            }
        }
    }

    drawCell(x, y) {
        const key = x + ',' + y;
        this.cells.get(key)?.destroy();
        this.cells.delete(key);

        const L = this.level;
        let img = null;

        if (L.map[y]?.[x] === 1) {
            img = this.addSprite(x, y, 'wall');
        } else if (L.player.x === x && L.player.y === y) {
            img = this.addSprite(x, y, 'player', 0.8);
        } else {
            const enemy = L.enemies.find(e => e.x === x && e.y === y);
            if (enemy) {
                const tool = TOOLS.find(t => t.id === enemy.type);
                if (!tool) return;
                img = this.addSprite(x, y, tool.tex, tool.scale);
                if (enemy.script) img.setTint(0xff88ff); // враг со скриптом
            }
        }

        if (img) this.cells.set(key, img);
    }

    centerOnPlayer() {
        const p = this.level.player;
        this.mainCam.centerOn((p.x + 0.5) * TILE, (p.y + 0.5) * TILE);
    }

    //--Интерфейс--
    buildUI() {
        this.ui.removeAll(true);
        this.buttons = [];

        const W = this.scale.width;
        const H = this.scale.height;

        const panel = (x, y, w, h) => {
            this.ui.add(this.add.rectangle(x, y, w, h, 0x1d2127).setOrigin(0));
        };

        const button = (x, y, w, h, label, onTap) => {
            const rect = this.add.rectangle(x + 2, y + 2, w - 4, h - 4, 0x2b3139).setOrigin(0);
            this.ui.add(rect);
            if (label) {
                const text = this.add.text(x + w / 2, y + h / 2, label, {
                    fontSize: '14px', color: '#e6e9ee'
                }).setOrigin(0.5);
                this.ui.add(text);
            }
            const item = { x, y, w, h, onTap, rect };
            this.buttons.push(item);
            return item;
        };

        // Верхняя панель
        panel(0, 0, W, TOP);
        // [подпись, действие, относительная ширина]
        const actions = [
            ['<', () => this.openLevel(this.index - 1), 0.6],
            [(this.index + 1) + '/' + this.store.levels.length, () => {}, 0.7],
            ['>', () => this.openLevel(this.index + 1), 0.6],
            ['Отмена', () => this.undo(), 1.2],
            ['−', () => this.zoom(-0.1), 0.6],
            ['+', () => this.zoom(0.1), 0.6],
            ['Меню', () => this.openMenu(), 1.1],
            ['Экспорт', () => this.openExport(), 1.3],
            ['Играть', () => this.play(), 1.2],
            ['полноэкран', () => this.scale.startFullscreen(), 1.5]
        ];
        const total = actions.reduce((sum, a) => sum + a[2], 0);
        const unit = Math.min(70, W / total);
        let bx = 0;
        for (const [label, fn, size] of actions) {
            button(bx, 0, size * unit, TOP, label, fn);
            bx += size * unit;
        }

        // Инструменты внизу
        panel(0, H - BOTTOM, W, BOTTOM);
        const tw = Math.min(64, W / TOOLS.length);
        this.toolButtons = TOOLS.map((tool, i) => {
            const b = button(i * tw, H - BOTTOM, tw, BOTTOM, tool.text || '', () => this.selectTool(tool.id));
            if (tool.tex) {
                const icon = this.add.image(i * tw + tw / 2, H - BOTTOM / 2, tool.tex);
                icon.setScale(Math.min(tw - 8, 40) / Math.max(icon.width, icon.height) * 1.2);
                this.ui.add(icon);
            }
            b.id = tool.id;
            return b;
        });

        this.info = this.add.text(8, TOP + 6, '', { fontSize: '14px', color: '#8b949e' });
        this.ui.add(this.info);

        // Джойстик камеры
        this.joy.cx = 75;
        this.joy.cy = H - BOTTOM - 70;
        this.joy.r = 55;
        this.ui.add(this.add.circle(this.joy.cx, this.joy.cy, this.joy.r, 0x888888, 0.3));
        this.joy.knob = this.add.circle(this.joy.cx, this.joy.cy, 25, 0xffffff, 0.6);
        this.ui.add(this.joy.knob);

        this.selectTool(this.tool);
    }

    selectTool(id) {
        this.tool = id;
        for (const b of this.toolButtons) {
            b.rect.setFillStyle(b.id === id ? 0x007f8c : 0x2b3139);
        }
        this.info.setText(TOOLS.find(t => t.id === id).name);
    }

    zoom(step) {
        this.mainCam.setZoom(Phaser.Math.Clamp(this.mainCam.zoom + step, 0.2, 1.5));
    }

    //--Касания--
    onDown(pointer) {
        if (this.overlay) return;

        const { x, y } = pointer;

        const b = this.buttons.find(i => x >= i.x && x < i.x + i.w && y >= i.y && y < i.y + i.h);
        if (b) {
            b.onTap();
            return;
        }
        if (y < TOP || y > this.scale.height - BOTTOM) return;

        if (Math.hypot(x - this.joy.cx, y - this.joy.cy) <= this.joy.r + 15) {
            this.joy.id = pointer.id;
            this.moveJoystick(pointer);
            return;
        }

        if (this.paintId !== null) return;
        this.paintId = pointer.id;
        this.strokeSaved = false;
        this.paint(pointer);
    }

    onMove(pointer) {
        if (pointer.id === this.joy.id) {
            this.moveJoystick(pointer);
        } else if (pointer.id === this.paintId && (this.tool === 'wall' || this.tool === 'erase')) {
            // протягиванием пальца рисуются только стены и ластик
            if (pointer.y > TOP && pointer.y < this.scale.height - BOTTOM) this.paint(pointer);
        }
    }

    onUp(pointer) {
        if (pointer.id === this.joy.id) {
            this.joy.id = null;
            this.joy.dx = 0;
            this.joy.dy = 0;
            this.joy.knob.setPosition(this.joy.cx, this.joy.cy);
        }
        if (pointer.id === this.paintId) {
            this.paintId = null;
            if (this.strokeSaved) this.sync();
        }
    }

    paint(pointer) {
        const point = this.mainCam.getWorldPoint(pointer.x, pointer.y);
        const x = Math.floor(point.x / TILE);
        const y = Math.floor(point.y / TILE);
        if (this.level.map[y]?.[x] === undefined) return;

        this.info.setText(TOOLS.find(t => t.id === this.tool).name + '  x: ' + x + '  y: ' + y);

        // Одно движение пальца = один шаг отмены
        const before = this.level;
        if (this.applyTool(x, y) && !this.strokeSaved) {
            this.history.push(before);
            if (this.history.length > 50) this.history.shift();
            this.strokeSaved = true;
        }
    }

    moveJoystick(pointer) {
        let dx = pointer.x - this.joy.cx;
        let dy = pointer.y - this.joy.cy;
        const len = Math.hypot(dx, dy);

        if (len > this.joy.r) {
            dx *= this.joy.r / len;
            dy *= this.joy.r / len;
        }

        this.joy.knob.setPosition(this.joy.cx + dx, this.joy.cy + dy);
        this.joy.dx = dx / this.joy.r;
        this.joy.dy = dy / this.joy.r;
    }

    update(time, delta) {
        const cam = this.mainCam;
        const step = 500 * (delta / 1000) / cam.zoom;

        const w = this.level.map[0].length * TILE;
        const h = this.level.map.length * TILE;

        // Центр камеры не выходит за пределы карты
        const cx = Phaser.Math.Clamp(cam.scrollX + cam.width / 2 + this.joy.dx * step, 0, w);
        const cy = Phaser.Math.Clamp(cam.scrollY + cam.height / 2 + this.joy.dy * step, 0, h);
        cam.setScroll(cx - cam.width / 2, cy - cam.height / 2);
    }

    //--Окна (обычный HTML: так на телефоне работают копирование и вставка)--
    openOverlay() {
        this.closeOverlay();
        this.paintId = null;
        this.onUp({ id: this.joy.id });

        const box = document.createElement('div');
        box.style.cssText =
            'position:fixed;inset:0;z-index:1000;background:rgba(10,12,15,.96);' +
            'display:flex;flex-direction:column;gap:8px;padding:12px;overflow:auto;' +
            'color:#e6e9ee;font:16px sans-serif;';

        // чтобы касания в окне не доходили до Phaser
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
            box.addEventListener(type, e => e.stopPropagation());
        }

        document.body.appendChild(box);
        this.overlay = box;
        return box;
    }

    closeOverlay() {
        this.overlay?.remove();
        this.overlay = null;
    }

    htmlButton(parent, label, onClick) {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText =
            'min-height:44px;padding:0 14px;border:0;border-radius:8px;' +
            'background:#2b3139;color:#e6e9ee;font-size:16px;';
        b.addEventListener('click', onClick);
        parent.appendChild(b);
        return b;
    }

    htmlRow(parent) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';
        parent.appendChild(row);
        return row;
    }

    htmlTextarea(parent, value) {
        const area = document.createElement('textarea');
        area.value = value;
        area.wrap = 'off';
        area.style.cssText =
            'flex:1;min-height:120px;background:#14171b;color:#e6e9ee;' +
            'border:1px solid #2b3139;border-radius:8px;font:12px monospace;' +
            'white-space:pre;overflow:auto;';
        parent.appendChild(area);
        return area;
    }

    openExport() {
        const box = this.openOverlay();
        const row = this.htmlRow(box);
        const hint = document.createElement('div');
        box.appendChild(hint);
        const area = this.htmlTextarea(box, '');
        area.readOnly = true;

        const show = (text, note) => {
            area.value = text;
            hint.textContent = note;
            copy.textContent = 'Копировать';
        };
        const showLevel = () => show(
            toFileText(this.toGame(this.level)),
            'Вставь в levels.json внутрь "levels": [ ... ], между уровнями нужна запятая'
        );
        const showAll = () => show(
            toFileText(this.store) + '\n',
            'Замени этим всё содержимое levels.json'
        );

        this.htmlButton(row, 'Этот уровень', showLevel);
        this.htmlButton(row, 'Весь файл', showAll);
        const copy = this.htmlButton(row, 'Копировать', async () => {
            try {
                await navigator.clipboard.writeText(area.value);
            } catch (e) {
                // без https: старый способ
                area.select();
                if (!document.execCommand('copy')) {
                    copy.textContent = 'Выдели и скопируй вручную';
                    return;
                }
            }
            copy.textContent = 'Скопировано';
        });
        this.htmlButton(row, 'Закрыть', () => this.closeOverlay());

        showLevel();
    }

    openMenu() {
        const box = this.openOverlay();
        const close = (action) => () => {
            this.closeOverlay();
            action?.();
        };

        this.htmlButton(this.htmlRow(box), 'Закрыть', close());

        // Размер карты
        const sizeRow = this.htmlRow(box);
        const field = (label, value) => {
            sizeRow.append(label);
            const input = document.createElement('input');
            input.type = 'number';
            input.value = value;
            input.style.cssText = 'width:70px;min-height:40px;font-size:16px;';
            sizeRow.appendChild(input);
            return input;
        };
        const w = field('Ширина', this.level.map[0].length);
        const h = field('Высота', this.level.map.length);
        this.htmlButton(sizeRow, 'Изменить размер', () => {
            this.resizeMap(Number(w.value), Number(h.value));
            this.closeOverlay();
        });

        // Уровни
        const row = this.htmlRow(box);
        this.htmlButton(row, 'Новый уровень', close(() =>
            this.addLevel(this.toGame(this.emptyLevel(20, 20)))
        ));
        this.htmlButton(row, 'Копия уровня', close(() =>
            this.addLevel(JSON.parse(JSON.stringify(this.toGame(this.level))))
        ));
        this.htmlButton(row, 'Удалить уровень', close(() => {
            if (confirm('Удалить уровень ' + (this.index + 1) + '?')) this.deleteLevel();
        }));
    }
}
