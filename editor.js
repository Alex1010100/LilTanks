// Редактор уровней для Lil Tanks. Лежит рядом с LilTanks.js.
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
    { id: 'turret',   tex: 'enemy_turret',   scale: ENEMY_STATS.turret.scale,   name: 'Турель' },
    { id: 'trigger',  color: 0xffff00,                   name: 'Триггер' },
    { id: 'lever',    tex: 'lever',          scale: 1,   name: 'Рычаг' }
];

const BLOCK_TOOLS = { trigger: 'triggers', lever: 'levers' };
const ACTION_NAMES = { clear: 'Убрать блоки', make: 'Поставить блоки', spawn: 'Заспавнить врагов' };
const MAKE_TYPES = { wall: 'Стена', trigger: 'Триггер', lever: 'Рычаг', exit: 'Выход' };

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
        this.bakeSquare('ed_trigger', TILE, 0xffff00, 0.3);
        this.bakeSquare('ed_mark', TILE - 6, 0x00e5ff, 0.55);
        this.bakeCircle('ed_joy', 55, 0x888888, 0.3);
        this.bakeCircle('ed_knob', 25, 0xffffff, 0.6);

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
        this.tapCell = null;
        this.fsPointer = null;
        this.lastCell = '';
        this.pick = null;   // режим выбора клеток для скрипта
        this.viewKey = '';
        this.fpsAt = 0;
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
            if (isPlayer) return false;
            const freed = this.removeBlockCell(x, y);
            if (L.map[y][x] === 1 && !freed) return false;
            L.map[y][x] = 1;
            removeEnemy();
            if (freed) this.drawBlocks();
        } else if (this.tool === 'erase') {
            const freed = this.removeBlockCell(x, y);
            if (L.map[y][x] === 0 && index < 0 && !freed) return false;
            L.map[y][x] = 0;
            removeEnemy();
            if (freed) this.drawBlocks();
        } else if (this.tool === 'player') {
            if (isPlayer) return false;
            const freed = this.removeBlockCell(x, y, ['levers']);
            const old = { ...L.player };
            L.player = { x, y };
            L.map[y][x] = 0;
            removeEnemy();
            if (freed) this.drawBlocks();
            this.drawCell(old.x, old.y);
        } else {
            if (isPlayer || (index >= 0 && L.enemies[index].type === this.tool)) return false;
            const freed = this.removeBlockCell(x, y, ['levers']);
            removeEnemy();
            L.map[y][x] = 0;
            L.enemies.push({ type: this.tool, x, y });
            if (freed) this.drawBlocks();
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
        for (const kind of ['triggers', 'levers']) {
            next[kind] = old[kind].flatMap(block => {
                const cells = this.cellsOf(block).filter(c => c.x < w && c.y < h);
                return cells.length ? [{ ...block, ...this.packCells(cells) }] : [];
            });
        }

        this.setLevel(next);
    }

    //--Отрисовка--
    // Картинка-квадрат рисуется на порядок дешевле, чем отдельная фигура
    bakeSquare(key, size, color, alpha) {
        if (this.textures.exists(key)) return;

        const g = this.make.graphics({ x: 0, y: 0 }, false);
        g.fillStyle(color, alpha);
        g.fillRect(0, 0, size, size);
        g.generateTexture(key, size, size);
        g.destroy();
    }

    bakeCircle(key, r, color, alpha) {
        if (this.textures.exists(key)) return;

        const g = this.make.graphics({ x: 0, y: 0 }, false);
        g.fillStyle(color, alpha);
        g.fillCircle(r, r, r);
        g.generateTexture(key, r * 2, r * 2);
        g.destroy();
    }

    // Полная перерисовка: только при открытии уровня, отмене и смене размера
    redraw() {
        this.world.removeAll(true); // true = уничтожить
        this.cells = new Map();

        const h = this.level.map.length;
        const w = this.level.map[0].length;

        // Вся сетка: один объект с той же текстурой пола, что и в игре
        this.world.add(
            this.add.tileSprite(0, 0, w * TILE, h * TILE, 'floor').setOrigin(0)
        );

        // Слои: клетки снизу, триггеры, рычаги и выделение сверху
        this.cellLayer = this.add.container(0, 0);
        this.blockLayer = this.add.container(0, 0);
        this.markLayer = this.add.container(0, 0);
        this.world.add([this.cellLayer, this.blockLayer, this.markLayer]);

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) this.drawCell(x, y);
        }

        this.drawBlocks();
        this.drawMarks();
    }

    addImage(layer, x, y, key, scale = 1) {
        const img = this.add.image((x + 0.5) * TILE, (y + 0.5) * TILE, key).setScale(scale);
        layer.add(img);
        this.viewKey = ''; // появился новый объект: пересчитать видимость
        return img;
    }

    drawBlocks() {
        this.blockLayer.removeAll(true);

        for (const [list, key] of [[this.level.triggers, 'ed_trigger'], [this.level.levers, 'lever']]) {
            for (const data of list) {
                for (const { x, y } of this.cellsOf(data)) {
                    this.addImage(this.blockLayer, x, y, key);
                }
            }
        }
    }

    drawMarks() {
        this.markLayer.removeAll(true);

        for (const { x, y } of this.pick?.cells || []) {
            this.addImage(this.markLayer, x, y, 'ed_mark');
        }
    }

    drawCell(x, y) {
        const key = x + ',' + y;
        this.cells.get(key)?.destroy();
        this.cells.delete(key);

        const L = this.level;
        let img = null;

        if (L.map[y]?.[x] === 1) {
            img = this.addImage(this.cellLayer, x, y, 'wall');
        } else if (L.player.x === x && L.player.y === y) {
            img = this.addImage(this.cellLayer, x, y, 'player', 0.8);
        } else {
            const enemy = L.enemies.find(e => e.x === x && e.y === y);
            if (enemy) {
                const tool = TOOLS.find(t => t.id === enemy.type);
                if (!tool) return;
                img = this.addImage(this.cellLayer, x, y, tool.tex, tool.scale);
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

        // Здесь только запоминаем кнопки, рисует их drawUI()
        const button = (x, y, w, h, label, onTap, tool) => {
            this.buttons.push({ x, y, w, h, label, onTap, tool });
        };

        // Верхняя панель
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
            ['Экран', 'fullscreen', 1.2]
        ];
        if (this.pick) {
            actions.splice(0, actions.length,
                ['Готово', () => this.endPick(true), 1.6],
                ['Отмена', () => this.endPick(false), 1.4],
                ['−', () => this.zoom(-0.1), 0.8],
                ['+', () => this.zoom(0.1), 0.8]
            );
        }
        const total = actions.reduce((sum, a) => sum + a[2], 0);
        const unit = Math.min(70, W / total);
        let bx = 0;
        for (const [label, fn, size] of actions) {
            button(bx, 0, size * unit, TOP, label, fn);
            bx += size * unit;
        }

        // Инструменты внизу (в режиме выбора клеток их нет)
        const tw = Math.min(64, W / TOOLS.length);
        if (!this.pick) {
            TOOLS.forEach((tool, i) => {
                button(i * tw, H - BOTTOM, tw, BOTTOM, tool.text || '',
                    () => this.selectTool(tool.id), tool);
            });
        }

        // Каждая панель: одна картинка вместо десятков объектов
        this.topPanel = this.createPanel('ed_top', 0, W, TOP);
        this.bottomPanel = this.createPanel('ed_bottom', H - BOTTOM, W, BOTTOM);

        this.info = this.add.text(8, TOP + 6, '', { fontSize: '14px', color: '#8b949e' });
        this.ui.add(this.info);

        this.fps = this.add.text(W - 8, TOP + 6, '', {
            fontSize: '14px', color: '#8b949e'
        }).setOrigin(1, 0);
        this.ui.add(this.fps);

        // Джойстик камеры
        this.joy.cx = 75;
        this.joy.cy = H - BOTTOM - 70;
        this.joy.r = 55;
        this.ui.add(this.add.image(this.joy.cx, this.joy.cy, 'ed_joy'));
        this.joy.knob = this.add.image(this.joy.cx, this.joy.cy, 'ed_knob');
        this.ui.add(this.joy.knob);

        this.selectTool(this.tool);
    }

    createPanel(key, y, w, h) {
        if (this.textures.exists(key)) this.textures.remove(key);

        const texture = this.textures.createCanvas(key, Math.ceil(w), h);
        this.ui.add(this.add.image(0, y, key).setOrigin(0));
        return { texture, y };
    }

    // Перерисовывается только когда что-то поменялось, а не каждый кадр
    drawUI() {
        for (const { texture, y } of [this.topPanel, this.bottomPanel]) {
            const ctx = texture.context;

            ctx.fillStyle = '#1d2127';
            ctx.fillRect(0, 0, texture.width, texture.height);
            ctx.font = '14px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            const inside = this.buttons.filter(b => b.y >= y && b.y < y + texture.height);

            for (const b of inside) {
                const cx = b.x + b.w / 2;
                const cy = b.y - y + b.h / 2;

                ctx.fillStyle = b.tool?.id === this.tool ? '#007f8c' : '#2b3139';
                ctx.fillRect(b.x + 2, b.y - y + 2, b.w - 4, b.h - 4);

                if (b.tool?.tex) {
                    const icon = this.textures.get(b.tool.tex).getSourceImage();
                    const k = Math.min(b.w - 8, 40) / Math.max(icon.width, icon.height) * 1.2;
                    ctx.drawImage(icon, cx - icon.width * k / 2, cy - icon.height * k / 2,
                        icon.width * k, icon.height * k);
                } else if (b.tool?.color) {
                    ctx.fillStyle = 'rgba(255, 255, 0, 0.6)';
                    const size = Math.min(b.w - 10, 30);
                    ctx.fillRect(cx - size / 2, cy - 15, size, 30);
                } else {
                    ctx.fillStyle = '#e6e9ee';
                    ctx.fillText(b.label, cx, cy);
                }
            }

            texture.refresh();
        }
    }

    selectTool(id) {
        this.tool = id;
        this.drawUI();
        this.info.setText(this.pick ? this.pick.title : TOOLS.find(t => t.id === id).name);
    }

    zoom(step) {
        this.mainCam.setZoom(Phaser.Math.Clamp(this.mainCam.zoom + step, 0.2, 1.5));
    }

    //--Касания--
    onDown(pointer) {
        if (this.overlay) return;

        const { x, y } = pointer;

        const b = this.buttons.find(i => x >= i.x && x < i.x + i.w && y >= i.y && y < i.y + i.h);
        if (b?.onTap === 'fullscreen') {
            // браузер разрешает полный экран только по отпусканию пальца
            this.fsPointer = pointer.id;
            return;
        }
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
        this.pickAdd = null;
        this.lastCell = '';
        // копия для отмены: один раз на движение пальца, а не на каждый сдвиг
        this.strokeBefore = this.pick || BLOCK_TOOLS[this.tool] ? null : JSON.stringify(this.level);
        this.paint(pointer);
    }

    onMove(pointer) {
        if (pointer.id === this.joy.id) {
            this.moveJoystick(pointer);
        } else if (pointer.id === this.paintId &&
            (this.pick || this.tool === 'wall' || this.tool === 'erase')) {
            // протягиванием пальца рисуются только стены, ластик и выбор клеток
            if (pointer.y > TOP && pointer.y < this.scale.height - BOTTOM) this.paint(pointer);
        }
    }

    onUp(pointer) {
        if (this.fsPointer !== null && pointer.id === this.fsPointer) {
            this.fsPointer = null;
            this.scale.toggleFullscreen();
        }
        if (pointer.id === this.joy.id) {
            this.joy.id = null;
            this.joy.dx = 0;
            this.joy.dy = 0;
            this.joy.knob.setPosition(this.joy.cx, this.joy.cy);
        }
        if (this.paintId !== null && pointer.id === this.paintId) {
            this.paintId = null;
            if (this.strokeSaved) this.sync();

            // окно открываем по отпусканию пальца
            const tap = this.tapCell;
            this.tapCell = null;
            if (tap) this.openBlock(tap.kind, tap.x, tap.y);
        }
    }

    paint(pointer) {
        const point = this.mainCam.getWorldPoint(pointer.x, pointer.y);
        const x = Math.floor(point.x / TILE);
        const y = Math.floor(point.y / TILE);
        if (this.level.map[y]?.[x] === undefined) return;

        // палец всё ещё на той же клетке: делать нечего
        const cell = x + ',' + y;
        if (cell === this.lastCell) return;
        this.lastCell = cell;

        const title = this.pick ? this.pick.title : TOOLS.find(t => t.id === this.tool).name;
        this.info.setText(title + '  x: ' + x + '  y: ' + y);

        if (this.pick) {
            this.togglePick(x, y);
            return;
        }
        if (BLOCK_TOOLS[this.tool]) {
            this.tapCell = { kind: BLOCK_TOOLS[this.tool], x, y };
            return;
        }

        // Одно движение пальца = один шаг отмены
        if (this.applyTool(x, y) && !this.strokeSaved) {
            this.history.push(this.strokeBefore);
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
        const step = 700 * (delta / 1000) / cam.zoom;

        const w = this.level.map[0].length * TILE;
        const h = this.level.map.length * TILE;

        // Центр камеры не выходит за пределы карты
        const cx = Phaser.Math.Clamp(cam.scrollX + cam.width / 2 + this.joy.dx * step, 0, w);
        const cy = Phaser.Math.Clamp(cam.scrollY + cam.height / 2 + this.joy.dy * step, 0, h);
        cam.setScroll(cx - cam.width / 2, cy - cam.height / 2);
        this.cull(cx, cy);

        if (time - this.fpsAt > 500) {
            this.fpsAt = time;
            this.fps.setText('FPS ' + Math.round(this.game.loop.actualFps));
        }
    }

    // Рисуем только то, что попадает в экран
    cull(cx, cy) {
        const cam = this.mainCam;
        const key = [Math.round(cx), Math.round(cy), cam.zoom, cam.width, cam.height].join();
        if (key === this.viewKey) return; // камера и карта не менялись
        this.viewKey = key;

        const halfW = cam.width / 2 / cam.zoom + TILE * 2;
        const halfH = cam.height / 2 / cam.zoom + TILE * 2;

        for (const layer of [this.cellLayer, this.blockLayer, this.markLayer]) {
            for (const obj of layer.list) {
                obj.visible = Math.abs(obj.x - cx) < halfW && Math.abs(obj.y - cy) < halfH;
            }
        }
    }

    //--Триггеры и рычаги--
    // [{x, y}] -> { x, y } в формате уровня: число или массив
    packCells(cells) {
        const xs = cells.map(c => c.x);
        const ys = cells.map(c => c.y);
        const pack = (list) => list.every(v => v === list[0]) ? list[0] : list;

        if (cells.length === 1) return { x: xs[0], y: ys[0] };

        // хотя бы одна из координат должна остаться массивом
        const x = pack(xs);
        return { x, y: Array.isArray(x) ? pack(ys) : ys };
    }

    // Убирает клетку у триггеров/рычагов. Блок без клеток удаляется
    removeBlockCell(x, y, kinds = ['triggers', 'levers']) {
        let removed = false;

        for (const kind of kinds) {
            this.level[kind] = this.level[kind].flatMap(block => {
                const cells = this.cellsOf(block);
                const rest = cells.filter(c => c.x !== x || c.y !== y);
                if (rest.length === cells.length) return [block];

                removed = true;
                return rest.length ? [{ ...block, ...this.packCells(rest) }] : [];
            });
        }

        return removed;
    }

    openBlock(kind, x, y) {
        const at = (k) => this.level[k].find(
            b => this.cellsOf(b).some(c => c.x === x && c.y === y)
        );
        // тап по уже стоящему блоку открывает его, даже если выбран другой инструмент
        const other = kind === 'triggers' ? 'levers' : 'triggers';
        if (!at(kind) && at(other)) kind = other;

        const block = at(kind);

        this.openEditor({
            title: kind === 'triggers' ? 'Триггер' : 'Рычаг',
            cells: block ? this.cellsOf(block) : [{ x, y }],
            script: block?.func,
            onSave: (cells, func) => this.saveBlock(kind, block, cells, func),
            onCancel: () => this.closeOverlay(),
            onDelete: block && (() => this.saveBlock(kind, block, [], {}))
        });
    }

    // Пустой список клеток удаляет блок
    saveBlock(kind, block, cells, func) {
        this.pushHistory();
        const L = this.level;

        const at = L[kind].indexOf(block);
        if (at >= 0) L[kind].splice(at, 1);

        if (kind === 'levers') {
            // рычаг твёрдый: игрок не может стоять внутри
            cells = cells.filter(c => c.x !== L.player.x || c.y !== L.player.y);
        }

        for (const { x, y } of cells) {
            this.removeBlockCell(x, y);
            L.map[y][x] = 0;
            if (kind === 'levers') {
                L.enemies = L.enemies.filter(e => e.x !== x || e.y !== y);
            }
        }

        if (cells.length) {
            const item = { ...this.packCells(cells), func };
            L[kind].splice(at >= 0 ? at : L[kind].length, 0, item);
        }

        this.closeOverlay();
        cells.forEach(c => this.drawCell(c.x, c.y));
        this.drawBlocks();
        this.sync();
    }

    //--Выбор клеток на карте--
    startPick(title, cells, done) {
        this.closeOverlay();
        this.pick = { title, cells: cells.map(c => ({ ...c })), done };
        this.buildUI();
        this.drawMarks();
    }

    togglePick(x, y) {
        const cells = this.pick.cells;
        const i = cells.findIndex(c => c.x === x && c.y === y);

        // первое касание решает: этим движением добавляем или убираем
        if (this.pickAdd === null) this.pickAdd = i < 0;

        if (this.pickAdd && i < 0) cells.push({ x, y });
        else if (!this.pickAdd && i >= 0) cells.splice(i, 1);

        this.drawMarks();
    }

    endPick(ok) {
        const { cells, done } = this.pick;
        this.pick = null;
        this.paintId = null;
        this.buildUI();
        this.drawMarks();
        done(ok ? cells : null);
    }

    //--Редактор скрипта--
    // func/script из уровня -> список действий
    toActions(script = {}) {
        const actions = [];

        for (const kind of ['clear', 'make', 'spawn']) {
            for (const data of [].concat(script[kind] || [])) {
                const action = { kind, cells: this.cellsOf(data) };
                if (kind === 'make') {
                    action.type = data.type || 'wall';
                    action.func = data.func;
                }
                if (kind === 'spawn') {
                    action.type = data.type;
                    action.script = data.script;
                }
                actions.push(action);
            }
        }

        return actions;
    }

    // ...и обратно. Действия без клеток отбрасываются
    fromActions(actions, pass) {
        const script = {};

        for (const kind of ['clear', 'make', 'spawn']) {
            const list = actions
                .filter(a => a.kind === kind && a.cells.length)
                .map(a => {
                    const cells = this.packCells(a.cells);
                    if (kind === 'clear') return cells;

                    const item = { type: a.type, ...cells };
                    if ((a.type === 'trigger' || a.type === 'lever') && a.func) item.func = a.func;
                    if (kind === 'spawn' && a.script) item.script = a.script;
                    return item;
                });

            if (list.length) script[kind] = list.length === 1 ? list[0] : list;
        }

        if (pass) script.Lvlpass = true;
        return script;
    }

    // cells не передаётся для вложенного скрипта (у него нет своих клеток)
    openEditor({ title, cells, script, onSave, onCancel, onDelete }) {
        const draft = {
            cells: cells && cells.map(c => ({ ...c })),
            actions: this.toActions(script),
            pass: !!script?.Lvlpass
        };

        const render = (scroll = 0) => {
            const box = this.openOverlay();
            const redo = () => render(box.scrollTop);

            const heading = document.createElement('b');
            heading.textContent = title;
            box.appendChild(heading);

            // Строка с клетками и кнопкой выбора на карте
            const cellsRow = (parent, label, target) => {
                const top = box.scrollTop;
                const row = this.htmlRow(parent);
                const text = target.cells.map(c => c.x + ',' + c.y).join('  ') || 'не выбраны';
                row.append(label + ': ' + text);
                this.htmlButton(row, 'Выбрать на карте', () => {
                    const scrollTop = box.scrollTop || top;
                    this.startPick(label, target.cells, (picked) => {
                        if (picked) target.cells = picked;
                        render(scrollTop);
                    });
                });
            };

            if (draft.cells) cellsRow(box, 'Клетки блока', draft);

            draft.actions.forEach((action, i) => {
                const card = document.createElement('div');
                card.style.cssText =
                    'border:1px solid #3a424c;border-radius:8px;padding:8px;' +
                    'display:flex;flex-direction:column;gap:8px;flex-shrink:0;';
                box.appendChild(card);

                const head = this.htmlRow(card);
                head.append(ACTION_NAMES[action.kind]);
                this.htmlButton(head, '✕', () => {
                    draft.actions.splice(i, 1);
                    redo();
                });

                if (action.kind !== 'clear') {
                    const options = action.kind === 'make'
                        ? MAKE_TYPES
                        : Object.fromEntries(Object.keys(ENEMY_STATS).map(
                            id => [id, TOOLS.find(t => t.id === id)?.name || id]
                        ));
                    this.htmlSelect(card, options, action.type, (value) => {
                        action.type = value;
                        redo();
                    });
                }

                cellsRow(card, 'Клетки', action);

                // Вложенные скрипты: у нового блока или у заспавненного врага
                const field = action.kind === 'spawn' ? 'script'
                    : (action.type === 'trigger' || action.type === 'lever') ? 'func'
                    : null;

                if (field) {
                    const label = action.kind === 'spawn' ? 'Скрипт после смерти' : 'Скрипт этого блока';
                    this.htmlButton(this.htmlRow(card), label + (action[field] ? ' ✓' : ''), () => {
                        const back = box.scrollTop;
                        this.openEditor({
                            title: title + ' → ' + label,
                            script: action[field],
                            onSave: (_, result) => {
                                action[field] = Object.keys(result).length ? result : undefined;
                                render(back);
                            },
                            onCancel: () => render(back)
                        });
                    });
                }
            });

            const add = this.htmlRow(box);
            const addAction = (label, action) => this.htmlButton(add, label, () => {
                draft.actions.push(action);
                redo();
            });
            addAction('+ Убрать', { kind: 'clear', cells: [] });
            addAction('+ Поставить', { kind: 'make', type: 'wall', cells: [] });
            addAction('+ Спавн', { kind: 'spawn', type: 'skeleton', cells: [] });

            const passRow = document.createElement('label');
            const check = document.createElement('input');
            check.type = 'checkbox';
            check.checked = draft.pass;
            check.style.cssText = 'width:22px;height:22px;vertical-align:middle;margin-right:8px;';
            check.addEventListener('change', () => { draft.pass = check.checked; });
            passRow.append(check, 'Пройти уровень');
            box.appendChild(passRow);

            const footer = this.htmlRow(box);
            this.htmlButton(footer, 'Сохранить', () =>
                onSave(draft.cells, this.fromActions(draft.actions, draft.pass))
            );
            this.htmlButton(footer, 'Отмена', onCancel);
            if (onDelete) this.htmlButton(footer, 'Удалить блок', onDelete);

            box.scrollTop = scroll;
        };

        render();
    }

    htmlSelect(parent, options, value, onChange) {
        const select = document.createElement('select');
        select.style.cssText =
            'min-height:44px;border-radius:8px;background:#2b3139;color:#e6e9ee;font-size:16px;';
        for (const [id, name] of Object.entries(options)) {
            const option = document.createElement('option');
            option.value = id;
            option.textContent = name;
            select.appendChild(option);
        }
        select.value = value;
        select.addEventListener('change', () => onChange(select.value));
        parent.appendChild(select);
        return select;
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

        // в полном экране видно только то, что внутри полноэкранного элемента
        (document.fullscreenElement || document.body).appendChild(box);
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
