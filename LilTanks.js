// Настройки врагов (внешность задаётся в createTextures). Их же читает редактор
export const ENEMY_STATS = {
    skeleton: {
        hp: 1,
        speed: 200,
        detectRange: 400,
        keepDistance: 0,
        fireRate: 2000,
        damage: 1,
        scale: 0.8,
        boxSize: 32
    },
    splitter: {
        hp: 3,
        speed: 100,
        detectRange: 800,
        keepDistance: 200,
        fireRate: 1500,
        damage: 1,
        bulletSpeed: 350,
        bulletSize: 40,
        slowTime: 3000,
        slowSpeed: 100,
        scale: 1,
        boxSize: 40
    },
    shooter: {
        hp: 3,
        speed: 150,
        detectRange: 800,
        keepDistance: 250,
        fireRate: 1000,
        damage: 2,
        bulletSpeed: 250,
        bulletSize: 30,
        scale: 1,
        boxSize: 40
    },
    tanker: {
        hp: 12,
        speed: 80,
        detectRange: 800,
        keepDistance: 0,
        fireRate: 1100,
        damage: 2,
        bulletSpeed: 300,
        bulletSize: 40,
        scale: 1.3,
        keepReload: true, // урон не сбивает перезарядку и выстрел
        wallSize: 44, // hitbox1: стены
        hitSize: 84   // hitbox2: снаряды игрока
    },
    turret: {
        hp: 10,
        speed: 0,
        detectRange: 800,
        keepDistance: 0,
        fireRate: 800,
        damage: 1,
        bulletSpeed: 400,
        bulletSize: 25,
        scale: 1,
        boxSize: 40
    }
};

export class MainMenu extends Phaser.Scene {
    constructor() {
        super({ key: 'MainMenu' });
    }

    preload() {
        this.load.font("mc", "Fonts/Minecraft.ttf");
        this.load.audio("begin", "SFX/Begin.mp3");
    }

    create() {
        this.scene.start('FMScene');

        const begin = this.sound.add("begin", { volume: 0.5 });

        const { width, height } = this.scale;

        const animTable = [
            "L_", "Li_", "Lil_",
            "Lil T_", "Lil Ta_", "Lil Tank_",
            "Lil Tanks", "Lil Tanks"
        ];

        let nameTxt = this.add.text(
            width / 2, height * 0.25,
            animTable[0],
            {
                fontSize: '50px',
                color: '#00dddd',
                fontFamily: "mc"
            }
        ).setOrigin(0.5);

        let index = 0;

        const anim = this.time.addEvent({
            delay: 200,
            loop: true,
            callback: () => {
                index += 1;
                if (index == 1) {
                    begin.play();
                }

                nameTxt.setText(animTable[index]);

                this.tweens.add({
                    targets: nameTxt,
                    duration: 100,
                    y: nameTxt.y - 10,
                    ease: "Power3",
                    yoyo: true,
                });

                if (index >= animTable.length - 1) {
                    anim.destroy();
                    nameTxt.setText("Lil Tanks");

                    this.tweens.add({
                        targets: [pb, pbtxt],
                        duration: 500,
                        y: pos[1],
                        ease: "Back.Out",
                    });
                }
            }
        });

        const pos = [
            width / 2,
            height / 2 + 20
        ];

        const pb = this.add.graphics();

        pb.setInteractive(
            new Phaser.Geom.Rectangle(-100, -40, 200, 80),
            Phaser.Geom.Rectangle.Contains
        );

        pb.fillStyle(0x00dddd);
        pb.fillRoundedRect(-100, -40, 200, 80, 5);

        pb.fillStyle(0x222222);
        pb.fillRoundedRect(-90, -30, 180, 60, 5);

        pb.setPosition(pos[0], pos[1] + 400);

        const pbtxt = this.add.text(
            pb.x, pb.y,
            'PLAY',
            {
                fontSize: '28px',
                color: '#00dddd',
                padding: { x: 20, y: 12 },
                fontFamily: "mc"
            }
        ).setOrigin(0.5);

        pb.on('pointerup', () => {
            this.scene.start('FMScene');
        });
    }
}

export class FMScene extends Phaser.Scene {
    constructor() {
        super({ key: 'FMScene' });
    }

    init(data) {
        // Номер уровня передаётся через scene.restart({ level })
        this.level = data.level || 1;
    }

    preload() {
        this.load.json("levels", "levels.json");

        this.load.image("arrow1", "Sprites/arrow.png");
        this.load.image("bowArrow", "Sprites/bowArrow.png");

        this.load.image("eball", "Sprites/eball.png");
        this.load.image("fireball", "Sprites/fireball.png");
        this.load.image("split", "Sprites/split.png");

        this.load.image("part", "Sprites/particle.png");

        this.load.font("mc", "Fonts/Minecraft.ttf");

        this.load.audio("shoot", "SFX/shoot.mp3");
        this.load.audio("punch1", "SFX/punchSfx.mp3");
        this.load.audio("death1", "SFX/deathSfx.mp3");
        this.load.audio("swordHit", "SFX/swordHit.mp3");
        this.load.audio("hit", "SFX/hit.mp3");

        this.load.audio("song1", "Music/Lil tanks.mp3");
    }

    create() {
        
        this.canMove = true;
        this.nameIndex = 0;
        this.pCanTakeDmg = true;
        this.aiming = false;
        this.levelDone = false;
        this.physics.resume(); // после прохождения уровня физика стояла на паузе
        this.uiCam = null;     // камера от прошлого запуска уже не существует

        this.punchsfx = this.sound.add("punch1", { loop: false, volume: 0.3 });
        this.shootsfx = this.sound.add("shoot", { loop: false, volume: 0.3 });
        this.deathsfx = this.sound.add("death1", { loop: false, volume: 0.5 });
        this.swordsfx = this.sound.add("swordHit", { loop: false, volume: 0.1 });
        this.hitsfx = this.sound.add("hit", { loop: false, volume: 0.5 });

        this.song1 = this.sound.add("song1",{loop: true, volume: 0.2});
       // this.song1.play();

        this.cameraZoom = 0.6;
        this.chosenItem = "bow";
        this.fireDelay = 400;
        this.nextFire = 0;

        this.input.addPointer(4);

        this.speed = 300;
        this.enemySlowed = false;

        // true = показать хитбоксы (зелёный = основной, красный = hitbox2 у танкера)
        this.debugHitboxes = false;

        // true = подписать на каждой клетке её координаты x,y
        this.debugMap = true;

        // Сколько мс враг помнит точную позицию игрока после потери из виду
        this.enemyMemory = 7000;

        // Переиспользуемая геометрия для проверок лучей (без аллокаций в цикле)
        this._ray = new Phaser.Geom.Line();
        this._rect = new Phaser.Geom.Rectangle();

        this.enemyStats = ENEMY_STATS;

        this.cameras.main.setBackgroundColor('#20252b');

        this.createTextures(); // до создания пола, игрока и уровня

        // Проблема 4: один tileSprite 4000x4000 вместо 64 спрайтов 500x500
        this.floorSprite = this.add.tileSprite(0, 0, 4000, 4000, "floor")
            .setOrigin(0)
            .setAlpha(0.3);

        // Player
        this.enemies = this.add.group();           // только спрайты (без физики)
        this.wallBoxes = this.physics.add.group(); // двигаемые хитбоксы: стены, столкновения, контакт с игроком
        this.hitBoxes = this.physics.add.group();  // хитбоксы для снарядов игрока

        this.player = this.add.sprite(500, 500, "player");
        this.player.setDepth(2);
        this.player.name = "p";
        this.player.setScale(0.8);
        this.player.hp = 999;

        this.player.dot = this.add.circle(
            this.player.x,
            this.player.y,
            10,
            0xffffff
        ).setDepth(10).setAlpha(0);

        this.physics.add.existing(this.player);
        this.player.body.setSize(40, 40); // по центру спрайта

        // Контактный урон по игроку
        this.physics.add.overlap(
            this.player,
            this.wallBoxes,
            (player, box) => {
                const enemy = box.enemyRef;
                if (!enemy || !enemy.active) return;
                this.Pdamage(player, enemy);
            }
        );

        this.cameras.main.startFollow(
            this.player,
            true,
            0.08,
            0.08
        );

        this.physics.add.collider(this.wallBoxes, this.wallBoxes);

        this.mainCam = this.cameras.main;
        this.mainCam.setZoom(this.cameraZoom);

        this.setupLevel();

        this.loadWeapons();

        this.makeUI("js");

        // Проблема 2: единый эмиттер частиц вместо создания/удаления на каждый взрыв
        this.particleEmitter = this.add.particles(0, 0, "part", {
            emitting: false,
            speed: { min: 200, max: 300 },
            angle: { min: 0, max: 360 },
            scale: { start: 0.1, end: 0 },
            blendMode: "NORMAL",
            lifespan: 250
        }).setDepth(20);

        if (this.uiCam) {
            this.uiCam.ignore(this.particleEmitter);
        }

        // Проблема 3: пул текстовых объектов для всплывающего урона
        this.floatingTextPool = [];
        for (let i = 0; i < 20; i++) {
            const t = this.add.text(0, 0, "", {
                fontSize: "40px",
                color: "#ff0000",
                fontFamily: "mc"
            })
                .setDepth(5)
                .setVisible(false)
                .setActive(false);

            if (this.uiCam) {
                this.uiCam.ignore(t);
            }
            this.floatingTextPool.push(t);
        }

        //this.createEnemy("splitter", 650, 600);
    }

    //--Weapons--/
    loadWeapons() {
        // Индикатор направления ствола танка
        this.arrow1 = this.add.image(
            this.player.x,
            this.player.y,
            "arrow1"
        )
            .setScale(0.15)
            .setDepth(3);

        //--projectile colliders
        this.arrowsGroup = this.add.group();
        this.enemyProjGroup = this.add.group();

        this.physics.add.overlap(
            this.enemyProjGroup,
            this.player,
            (bullet, player) => {
                if (!bullet.active) return;

                this.particleAdd(250, bullet);

                bullet.destroy();
                this.Pdamage(player, bullet);
            }
        );

        this.physics.add.collider(
            this.enemyProjGroup,
            this.walls,
            (bullet, wall) => {
                if (!bullet.active) return;

                this.particleAdd(250, bullet);
                bullet.destroy();
            }
        );

        this.physics.add.collider(
            this.arrowsGroup,
            this.walls,
            (bullet, wall) => {
                if (!bullet.active) return;

                this.particleAdd(250, bullet);
                bullet.destroy();

                if (wall.lever) this.pullLever(wall.lever);
            }
        );

        this.physics.add.overlap(
            this.arrowsGroup,
            this.hitBoxes,
            (bullet, box) => {
                const enemy = box.enemyRef;
                if (!bullet.active || !enemy || !enemy.active) return;

                bullet.destroy();
                this.Pdamage(enemy, bullet);
            }
        );
    }

    playSfx(name) {
        const randomSound = Math.round(Phaser.Math.Between(-2, 2));
        name.setRate(1 + randomSound / 10);
        name.play();
    }

    Pdamage(obj1, obj2) {
        let sword = null;
        let enemy = null;

        if (obj1.name === "sword") {
            sword = obj1;
            enemy = obj2;
        }

        if (obj2.name === "sword") {
            sword = obj2;
            enemy = obj1;
        }

        if (sword && enemy) {
            let shakePower = null;
            let dmg = null;

            this.playSfx(this.punchsfx);
            this.particleAdd(250, enemy);

            shakePower = 0.04;
            dmg = sword.dmg;

            if (!enemy.keepReload) {
                if (enemy.shootTimer) {
                    enemy.shootTimer.remove();
                }
                this.tweens.killTweensOf(enemy);
                enemy.setScale(this.enemyStats[enemy.typeOf]["scale"]);

                enemy.shootCooldown = true;

                enemy.shootTimer = this.time.delayedCall(
                    enemy.fireRate,
                    () => {
                        if (enemy.active) {
                            enemy.shootCooldown = false;
                            enemy.shootTimer = null;
                        }
                    }
                );
            }

            if (!enemy.knockback) {
                enemy.knockback = true;

                const angle = Phaser.Math.Angle.Between(
                    this.player.x,
                    this.player.y,
                    enemy.x,
                    enemy.y
                );

                enemy.moveBox.body.setVelocity(
                    Math.cos(angle) * 500,
                    Math.sin(angle) * 500
                );

                this.time.delayedCall(150, () => {
                    if (!enemy.active) return;

                    enemy.moveBox.body.setVelocity(0, 0);
                    enemy.knockback = false;
                });
            }

            this.SwiminText(enemy, "-" + dmg, "#ff3300");

            this.cameraShake(50, shakePower);
            enemy.hp -= dmg;

            if (enemy.hp <= 0) {
                this.cameraShake(70, 0.06);

                if (enemy.timer) {
                    enemy.timer.remove();
                }

                this.particleAdd(500, enemy);

                if (enemy.shootTimer) {
                    enemy.shootTimer.remove();
                }

                this.playSfx(this.deathsfx);
                this.tweens.killTweensOf(enemy); // у танкера замах мог ещё идти
                enemy.destroy();

                const group = enemy.scriptGroup;
                if (group && --group.alive === 0) {
                    // Откладываем на кадр: мы сейчас внутри шага физики
                    this.time.delayedCall(0, () => this.runScript(group.script));
                }
            }
        }

        if (obj1.name == "p" && !this.levelDone) {
            if (this.pCanTakeDmg == true) {
                this.pCanTakeDmg = false;

                // obj2 — враг или его снаряд, у обоих есть typeOf
                const stats = this.enemyStats[obj2.typeOf];
                const dmg = stats.damage;

                if (stats.slowTime) {
                    this.enemySlowed = true;

                    if (this.player.SlowedTimer) {
                        this.player.SlowedTimer.remove();
                    }

                    this.player.SlowedTimer = this.time.delayedCall(stats.slowTime, () => {
                        this.enemySlowed = false;
                        this.player.SlowedTimer = null;

                        if (this.canMove) {
                            this.speed = 300;
                        }
                    });

                    this.speed = stats.slowSpeed;
                }

                this.playSfx(this.hitsfx);
                this.cameraShake(100, 0.05);

                this.player.hp -= dmg;
                this.hpText.setText("HP: " + this.player.hp);

                this.SwiminText(this.player, "-" + dmg, "#ff0000");

                this.time.delayedCall(1000, () => {
                    this.pCanTakeDmg = true;
                });

                console.log("huh");

                if (this.player.hp <= 0) {
                    this.pdeath();
                }
            }
        }
    }

    SwiminText(obj, text, clr) {
        let txt = this.floatingTextPool.find(item => !item.active);

        if (!txt) {
            txt = this.add.text(0, 0, "", {
                fontSize: "40px",
                color: clr,
                fontFamily: "mc"
            }).setDepth(5);
            if (this.uiCam) {
                this.uiCam.ignore(txt);
            }
            this.floatingTextPool.push(txt);
        }

        this.tweens.killTweensOf(txt);
        txt.setPosition(obj.x, obj.y);
        txt.setText(text);
        txt.setColor(clr);
        txt.setScale(1);
        txt.setAlpha(1);
        txt.setActive(true);
        txt.setVisible(true);

        this.tweens.add({
            targets: txt,
            duration: 500,
            scale: 1.3,
            y: obj.y - 50,
            ease: "Power3",
            onComplete: () => {
                txt.setActive(false);
                txt.setVisible(false);
            }
        });
    }

    cameraShake(dur, int) {
        this.cameras.main.resetFX();
        this.cameras.main.shake(dur, int);
    }

    makeUI() {
        // Fullscreen
        this.fs = this.add.rectangle(
            this.scale.width - 20,
            20,
            50,
            50,
            0xffffff,
            0.5
        )
            .setScrollFactor(0)
            .setInteractive();

        this.fs.on("pointerup", () => {
            this.scale.startFullscreen();
        });

        this.inGameUI = this.add.container(0, 0);
        this.inGameUI.add(this.fs);

        this.mainCam.ignore(this.inGameUI);

        this.uiCam = this.cameras.add(
            0,
            0,
            this.mainCam.width,
            this.mainCam.height
        );

        this.uiCam.setZoom(1);
        this.uiCam.ignore(
            this.children.list.filter(
                child => child !== this.inGameUI
            )
        );

        this.uiCam.ignore(this.enemies);

        // Joystick 1
        this.joystick1 = {
            posx: 100,
            posy: 250,
            active: false,
            pointerId: null,
            centerX: 100,
            centerY: 250,
            radius: 65,
            knobRadius: 30,
            dx: 0,
            dy: 0,
            angle: 0
        };

        this.joystickBase1 = this.add.circle(
            this.joystick1.posx,
            this.joystick1.posy,
            this.joystick1.radius,
            0x888888,
            0.35
        );

        this.joystickKnob1 = this.add.circle(
            this.joystickBase1.x,
            this.joystickBase1.y,
            this.joystick1.knobRadius,
            0xffffff,
            0.65
        );

        this.joystickBase1.setScrollFactor(0);
        this.joystickKnob1.setScrollFactor(0);

        this.inGameUI.add(this.joystickBase1);
        this.inGameUI.add(this.joystickKnob1);

        // Joystick 2
        this.joystick2 = {
            posx: 600,
            posy: 250,
            active: false,
            pointerId: null,
            centerX: 600,
            centerY: 250,
            radius: 65,
            knobRadius: 30,
            dx: 0,
            dy: 0,
            angle: 0
        };

        this.joystickBase2 = this.add.rectangle(
            this.joystick2.posx,
            this.joystick2.posy,
            120, 70,
            0x888888,
            0.35
        );

        this.joystickKnob2 = this.add.circle(
            this.joystickBase2.x,
            this.joystickBase2.y,
            this.joystick2.knobRadius,
            0xffffff,
            0.65
        );

        this.joystickBase2.setDepth(1000);
        this.joystickKnob2.setDepth(1001);

        this.inGameUI.add(this.joystickBase2);
        this.inGameUI.add(this.joystickKnob2);

        this.fireBtn = this.add.circle(
            600,
            130,
            40,
            0xff3300,
            0.35
        );
        this.fireBtn.active = false;
        this.fireBtn.pointerId = null;

        this.fireBtn.setDepth(1000);

        this.fireBtnTxt = this.add.text(
            this.fireBtn.x,
            this.fireBtn.y,
            "FIRE",
            {
                fontSize: "22px",
                color: "#ffffff",
                fontFamily: "mc"
            }
        ).setOrigin(0.5).setDepth(1001);

        this.inGameUI.add(this.fireBtn);
        this.inGameUI.add(this.fireBtnTxt);

        this.inGameUI.setScrollFactor(0);

        // Pointer inputs
        this.input.on('pointerdown', (pointer, gameObject) => {
            const d1 = Phaser.Math.Distance.Between(
                pointer.x, pointer.y,
                this.joystickBase1.x, this.joystickBase1.y
            );

            const d2 = Phaser.Math.Distance.Between(
                pointer.x, pointer.y,
                this.joystickBase2.x, this.joystickBase2.y
            );

            const d3 = Phaser.Math.Distance.Between(
                pointer.x, pointer.y,
                this.fireBtn.x, this.fireBtn.y
            );

            if (d1 < 70 && !this.joystick1.active) {
                this.joystick1.active = true;
                this.joystick1.pointerId = pointer.id;

                this.updateJoystick(
                    pointer,
                    this.joystick1,
                    this.joystickKnob1
                );
            } else if (d2 < 70 && !this.joystick2.active) {
                this.joystick2.active = true;
                this.joystick2.pointerId = pointer.id;

                this.updateJoystick(
                    pointer,
                    this.joystick2,
                    this.joystickKnob2
                );
            } else if (d3 < this.fireBtn.radius + 10 && !this.fireBtn.active) {
                this.fireBtn.active = true;
                this.fireBtn.pointerId = pointer.id;

                this.fireBtn.setFillStyle(0xff3300, 0.7);
            }
        });

        this.input.on('pointermove', pointer => {
            if (
                this.joystick1.active &&
                pointer.id === this.joystick1.pointerId
            ) {
                this.updateJoystick(
                    pointer,
                    this.joystick1,
                    this.joystickKnob1
                );
            } else if (
                this.joystick2.active &&
                pointer.id === this.joystick2.pointerId
            ) {
                this.updateJoystick(
                    pointer,
                    this.joystick2,
                    this.joystickKnob2
                );
            }
        });

        this.input.on('pointerup', pointer => {
            if (
                this.joystick1.active &&
                pointer.id === this.joystick1.pointerId
            ) {
                this.resetJoystick(1);
            } else if (
                this.joystick2.active &&
                pointer.id === this.joystick2.pointerId
            ) {
                this.resetJoystick(2);
            } else if (
                this.fireBtn.active &&
                pointer.id === this.fireBtn.pointerId
            ) {
                this.fireBtn.active = false;
                this.fireBtn.pointerId = null;

                this.fireBtn.setFillStyle(0xff3300, 0.35);
            }
        });

        let invSize = 35;

        this.finv = this.add.container(400, 300).setScrollFactor(0);
        this.inGameUI.add(this.finv);

        this.inv1 = this.add.rectangle(
            0, 0, invSize, invSize, 0xeeeeee
        ).setAlpha(0);

        this.finv.add(this.inv1);

        this.invChosen = 1;
        this.invTable = ["bow"];

        this.chosenItem = this.invTable[this.invChosen - 1];

        this.hpText = this.add.text(
            200,
            this.scale.height - 50,
            "HP: " + this.player.hp,
            { fontSize: "30px" }
        );

        this.inGameUI.add(this.hpText);

        // Кнопка есть, только если сцена редактора подключена (в релизе её не будет)
        if (this.scene.get('LevelEditor')) {
            const edit = this.add.text(12, 12, "EDITOR", {
                fontSize: "20px",
                color: "#ffffff",
                backgroundColor: "#2b3139",
                padding: { x: 10, y: 8 },
                fontFamily: "mc"
            }).setInteractive();

            edit.on("pointerdown", () => {
                this.scene.start('LevelEditor', { level: this.level });
            });

            this.inGameUI.add(edit);
            this.mainCam.ignore(edit);
        }
    }

    updateJoystick(pointer, name, knobname) {
        let dx = pointer.x - name.centerX;
        let dy = pointer.y - name.centerY;

        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > name.radius) {
            dx /= distance;
            dy /= distance;

            dx *= name.radius;
            dy *= name.radius;
        }

        knobname.setPosition(
            name.centerX + dx,
            name.centerY + dy
        );

        name.dx = dx / name.radius;
        name.dy = dy / name.radius;

        name.angle = Math.atan2(name.dy, name.dx);

        if (name == this.joystick2) {
            knobname.setPosition(
                name.centerX + dx,
                name.centerY
            );
            name.dy = 0;
        }
    }

    resetJoystick(jsnum) {
        const js = jsnum == 1 ? this.joystick1 : this.joystick2;
        const knob = jsnum == 1 ? this.joystickKnob1 : this.joystickKnob2;

        js.active = false;
        js.pointerId = null;
        js.dx = 0;
        js.dy = 0;

        knob.setPosition(
            js.centerX,
            js.centerY
        );
    }

    // Уровни лежат в levels.json: { "levels": [ { player, map, enemies, triggers, levers } ] }
    //   player: {x, y}; map: только 0 (пусто) и 1 (стена)
    //   enemies: {type, x, y, script?}; triggers и levers: {x, y, func}
    //   x и y: число или массив клеток (с нуля)
    //   func и script:
    //     clear: {x, y}                убрать стену, рычаг или триггер
    //     make:  {type, x, y, func}    type: "wall", "trigger", "lever", "exit"
    //     spawn: {type, x, y, script}
    //     Lvlpass: true                уровень пройден
    //   script выполняется, когда убиты все враги из своей записи
    setupLevel() {
        this.tileSize = 50;
        this.startX = 0;
        this.startY = 0;

        this.walls = this.physics.add.staticGroup();

        // Копия: во время игры карта меняется, а оригинал должен остаться целым
        const { levels } = JSON.parse(JSON.stringify(this.cache.json.get("levels")));
        this.levelCount = levels.length;
        if (this.level > this.levelCount) this.level = 1;

        const level = levels[this.level - 1];
        this.map = level.map;

        // Игрок
        const px = this.startX + (level.player.x + 0.5) * this.tileSize;
        const py = this.startY + (level.player.y + 0.5) * this.tileSize;
        this.player.setPosition(px, py);
        this.player.body.reset(px, py);
        this.cameras.main.centerOn(px, py);

        this.wallImages = [];
        this.leverCells = new Map();   // "x,y" -> группа рычагов
        this.triggerCells = new Map(); // "x,y" -> хитбокс триггера

        this.createLevers(level.levers); // до buildWalls: отмечает клетки в карте
        this.buildWalls();
        this.createTriggers(level.triggers);
        this.spawnEnemies(level.enemies);
        if (this.debugMap) this.createMapDebug();

        // Player and enemy collisions
        this.physics.add.collider(this.player, this.walls);
        this.physics.add.collider(this.walls, this.wallBoxes);
    }

    // Пересобирает все стены по this.map. Группа this.walls остаётся той же,
    // поэтому коллайдеры, созданные раньше, продолжают работать.
    buildWalls() {
        this.walls.clear(true, true);
        this.wallImages.forEach(img => img.destroy());
        this.wallImages = [];

        for (let y = 0; y < this.map.length; y++) {
            for (let x = 0; x < this.map[y].length; x++) {
                if (this.map[y][x] === 1) {
                    const worldX = this.startX + (x + 0.5) * this.tileSize;
                    const worldY = this.startY + (y + 0.5) * this.tileSize;
                    const img = this.add.image(worldX, worldY, "wall").setDepth(1);
                    if (this.uiCam) this.uiCam.ignore(img);
                    this.wallImages.push(img);
                }
            }
        }

        // Рычаги: отдельный блок на каждую клетку, входят в this.walls
        this.leverCells.forEach((lever, key) => {
            const [x, y] = key.split(",").map(Number);
            if (this.map[y][x] !== 7) return; // клетку убрали или заменили стеной

            const worldX = this.startX + (x + 0.5) * this.tileSize;
            const worldY = this.startY + (y + 0.5) * this.tileSize;

            const img = this.add.image(worldX, worldY, lever.used ? "lever_on" : "lever").setDepth(1);
            this.wallImages.push(img);

            const collider = this.add.rectangle(
                worldX, worldY, this.tileSize, this.tileSize, 0x000000, 0
            );
            collider.lever = lever;
            this.physics.add.existing(collider, true);
            this.walls.add(collider);

            if (this.uiCam) this.uiCam.ignore([img, collider]);
        });

        const height = this.map.length;
        const width = this.map[0].length;

        const used = Array.from(
            { length: height },
            () => Array(width).fill(false)
        );

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (used[y][x]) continue;

                if (this.map[y][x] !== 1) continue;

                // Find the widest horizontal wall section
                let w = 1;
                while (
                    x + w < width &&
                    this.map[y][x + w] === 1 &&
                    !used[y][x + w]
                ) {
                    w++;
                }

                // Extend the rectangle down where possible
                let h = 1;
                while (y + h < height) {
                    let canExpand = true;

                    for (let dx = 0; dx < w; dx++) {
                        if (
                            this.map[y + h][x + dx] !== 1 ||
                            used[y + h][x + dx]
                        ) {
                            canExpand = false;
                            break;
                        }
                    }

                    if (!canExpand) {
                        break;
                    }

                    h++;
                }

                // Mark all cells covered by this rectangle
                for (let dy = 0; dy < h; dy++) {
                    for (let dx = 0; dx < w; dx++) {
                        used[y + dy][x + dx] = true;
                    }
                }

                // Create one rectangle for the whole wall section
                const worldX = this.startX + (x + w / 2) * this.tileSize;
                const worldY = this.startY + (y + h / 2) * this.tileSize;

                if (this.map[y][x] === 1) {
                    const width = w * this.tileSize;
                    const height = h * this.tileSize;

                    // Отдельное невидимое тело коллизии
                    const collider = this.add.rectangle(
                        worldX,
                        worldY,
                        width,
                        height,
                        0x000000,
                        0
                    );

                    this.physics.add.existing(collider, true);
                    this.walls.add(collider);
                    if (this.uiCam) this.uiCam.ignore(collider);
                }
            }
        }
    }

    // Подписи "x,y": те же числа, что пишутся в триггерах (map[y][x])
    createMapDebug() {
        for (let y = 0; y < this.map.length; y++) {
            for (let x = 0; x < this.map[y].length; x++) {
                const label = this.add.text(
                    this.startX + (x + 0.5) * this.tileSize,
                    this.startY + (y + 0.5) * this.tileSize,
                    x + "," + y,
                    {
                        fontSize: "16px",
                        color: "#ffffff",
                    }
                ).setOrigin(0.5).setDepth(4); // поверх стен и врагов

                if (this.uiCam) this.uiCam.ignore(label);
            }
        }
    }

    //--Triggers--
    // Пары клеток из x/y. Если массив только один, второе число повторяется
    getCells(data) {
        const xs = [].concat(data.x);
        const ys = [].concat(data.y);

        return Array.from(
            { length: Math.max(xs.length, ys.length) },
            (_, i) => ({ x: xs[i] ?? xs[0], y: ys[i] ?? ys[0] })
        );
    }

    createTriggers(list, color = 0xffff00) {
        // false = сделать триггеры невидимыми
        const showTriggers = true;

        for (const data of list) {
            const brothers = [];
            let used = false;

            for (const { x, y } of this.getCells(data)) {
                const box = this.add.rectangle(
                    this.startX + (x + 0.5) * this.tileSize,
                    this.startY + (y + 0.5) * this.tileSize,
                    this.tileSize,
                    this.tileSize,
                    color,
                    showTriggers ? 0.3 : 0
                );

                if (this.uiCam) this.uiCam.ignore(box);

                this.physics.add.existing(box, true);
                brothers.push(box);
                this.triggerCells.set(x + "," + y, box);

                this.physics.add.overlap(this.player, box, () => {
                    if (used) return;
                    used = true;

                    // Откладываем на кадр: не меняем тела во время шага физики
                    this.time.delayedCall(0, () => {
                        brothers.forEach(b => b.destroy());
                        this.runScript(data.func);
                    });
                });
            }
        }
    }

    //--Levers--
    createLevers(list) {
        for (const data of list) {
            const lever = { func: data.func, used: false };

            for (const { x, y } of this.getCells(data)) {
                if (this.map[y]?.[x] === undefined) {
                    console.warn("Рычаг: клетки нет на карте", x, y);
                    continue;
                }

                this.map[y][x] = 7;
                this.leverCells.set(x + "," + y, lever);
            }
        }
    }

    pullLever(lever) {
        if (lever.used) return;
        lever.used = true;

        // Откладываем на кадр: не меняем тела во время шага физики
        this.time.delayedCall(0, () => {
            this.playSfx(this.swordsfx);
            this.refreshMap(); // перерисует рычаг (и братьев) во включённом виде
            this.runScript(lever.func);
        });
    }

    // Пересобрать стены и сбросить старые маршруты врагов
    refreshMap() {
        this.buildWalls();

        this.enemies.getChildren().forEach(enemy => {
            enemy.path = null;
            enemy.nextRepath = 0;
            enemy.noPathUntil = 0;
        });
    }

    //--Scripts (триггеры, рычаги, смерть врагов)--
    runScript(script = {}) {
        if (this.levelDone) return;

        let changed = false;

        for (const data of [].concat(script.clear || [])) {
            for (const { x, y } of this.getCells(data)) {
                if (this.map[y]?.[x] === undefined) continue;

                this.map[y][x] = 0;
                this.triggerCells.get(x + "," + y)?.destroy();
                this.triggerCells.delete(x + "," + y);
                changed = true;
            }
        }

        for (const data of [].concat(script.make || [])) {
            const type = data.type || "wall";

            if (type === "wall") {
                for (const { x, y } of this.getCells(data)) {
                    if (this.map[y]?.[x] !== undefined) this.map[y][x] = 1;
                }
                changed = true;
            } else if (type === "lever") {
                this.createLevers([data]);
                changed = true;
            } else if (type === "trigger") {
                this.createTriggers([data]);
            } else if (type === "exit") {
                this.createTriggers(
                    [{ x: data.x, y: data.y, func: { Lvlpass: true } }],
                    0x00ff44
                );
            } else {
                console.warn("make: неизвестный тип блока", type);
            }
        }

        if (changed) this.refreshMap();

        if (script.spawn) this.spawnEnemies(script.spawn, true);

        if (script.Lvlpass) this.passLevel();
    }

    // list: { type, x, y, script } или массив таких объектов
    spawnEnemies(list, withEffect = false) {
        for (const data of [].concat(list)) {
            if (!this.enemyStats[data.type]) {
                console.warn("spawn: неизвестный тип врага", data.type);
                continue;
            }

            // Общий счётчик на всю запись: script сработает после смерти последнего
            const group = data.script ? { script: data.script, alive: 0 } : null;

            for (const { x, y } of this.getCells(data)) {
                const cell = this.map[y]?.[x];

                if (cell === undefined || cell === 1 || cell === 7) {
                    console.warn("spawn: здесь нельзя заспавнить врага", x, y);
                    continue;
                }

                const worldX = this.startX + (x + 0.5) * this.tileSize;
                const worldY = this.startY + (y + 0.5) * this.tileSize;

                const enemy = this.createEnemy(data.type, worldX, worldY);

                if (group) {
                    enemy.scriptGroup = group;
                    group.alive++;
                }

                if (withEffect) this.particleAdd(400, { x: worldX, y: worldY });
            }
        }
    }

    passLevel() {
        if (this.levelDone || this.player.hp <= 0) return;

        this.levelDone = true;
        this.physics.pause();

        const last = this.level >= this.levelCount;

        const txt = this.add.text(
            this.scale.width / 2,
            this.scale.height / 2,
            last ? "You win!" : "Level passed",
            { fontSize: "50px", color: "#00dddd", fontFamily: "mc" }
        ).setOrigin(0.5);

        this.inGameUI.add(txt);
        this.mainCam.ignore(txt);

        this.time.delayedCall(2000, () => {
            this.scene.restart({ level: last ? 1 : this.level + 1 });
        });
    }

    particleAdd(power, name) {
        if (!this.particleEmitter) return;
        this.particleEmitter.lifespan = power;
        this.particleEmitter.explode(10, name.x, name.y);
    }

    createTextures() {
        const size = 80; // враги: с запасом под все выступающие части
        const c = size / 2; // центр врага внутри текстуры

        const bake = (key, draw, w = size, h = size) => {
            // При scene.restart() текстура уже есть
            if (this.textures.exists(key)) return;

            const g = this.make.graphics({ x: 0, y: 0 }, false);
            draw(g);
            g.generateTexture(key, w, h);
            g.destroy();
        };

        bake("enemy_skeleton", g => {
            g.fillStyle(0xeeeeee, 1);
            g.fillRoundedRect(c - 20, c - 20, 40, 40, 5);

            g.fillStyle(0x000000, 1);
            g.fillRoundedRect(c - 8, c - 8, 15, 15, 5);
        });

        bake("enemy_splitter", g => {
            g.fillStyle(0xffee00, 1);
            g.fillRoundedRect(c - 20, c - 20, 40, 40, 5);
            g.fillRoundedRect(c - 20, c - 20, 60, 10, 5);
            g.fillRoundedRect(c - 20, c + 15, 60, 10, 5);
        });

        bake("enemy_tanker", g => {
            g.fillStyle(0x00ee00, 1);

            g.fillRoundedRect(30, 30, 40, 40, 5);
            g.fillRoundedRect(20, 68, 60, 20, 5);
            g.fillRoundedRect(20, 12, 60, 20, 5);
            g.fillRoundedRect(40, 42, 60, 15, 5);
        }, 100, 100);

        bake("enemy_shooter", g => {
            g.fillStyle(0xff5500, 1);
            g.fillRoundedRect(c - 20, c - 20, 40, 40, 5);

            g.lineStyle(10, 0xff5500, 1);
            g.lineBetween(c, c, c + 30, c + 30);
            g.lineBetween(c, c, c + 30, c - 30);
        });

        bake("enemy_turret", g => {
            g.fillStyle(0xdd00cc, 1);
            g.fillCircle(c - 5, c, 20, 5);

            g.lineStyle(10, 0xdd00ee, 1);
            g.lineBetween(c, c, c + 30, c + 30);
            g.lineBetween(c, c, c + 30, c - 30);
        });

        // Игрок (центр 50, 50)
        bake("player", g => {
            g.fillStyle(0x4da6ff, 1);
            g.fillRoundedRect(30, 30, 40, 40, 5);
            g.fillRoundedRect(20, 68, 60, 20, 5);
            g.fillRoundedRect(20, 12, 60, 20, 5);
            g.fillRoundedRect(40, 42, 60, 15, 5);
        }, 100, 100);

        // Кусок пола 10x10 клеток
        bake("floor", g => {
            g.lineStyle(5, 0x30363d, 1);

            for (let i = 0; i <= 500; i += 50) {
                g.lineBetween(i, 0, i, 500);
                g.lineBetween(0, i, 500, i);
            }
        }, 500, 500);

        // Блок рычага: два вида, до и после выстрела
        const bakeLever = (key, knobX, knobColor) => bake(key, g => {
            g.fillStyle(0x666666, 1);
            g.fillRoundedRect(0, 0, 50, 50, 6);

            g.fillStyle(0x222222, 1);
            g.fillRoundedRect(10, 32, 30, 10, 4);

            g.lineStyle(6, 0xdddddd, 1);
            g.lineBetween(25, 36, knobX, 14);

            g.fillStyle(knobColor, 1);
            g.fillCircle(knobX, 14, 7);
        }, 50, 50);

        bakeLever("lever", 14, 0xff3300);    // выключен: влево, красный
        bakeLever("lever_on", 36, 0x00ee44); // включён: вправо, зелёный

        // Клетка стены (центр 25, 29: линии выступают на 4px сверху и снизу)
        bake("wall", g => {
            g.fillStyle(0xaaaaaa, 1);
            g.fillRect(0, 4, 50, 50);

            g.lineStyle(8, 0x555555, 1);
            g.lineBetween(0, 29, 50, 29);
            g.lineBetween(15, 54, 15, 29);
            g.lineBetween(35, 4, 35, 29);
            g.lineBetween(0, 54, 50, 54);
            g.lineBetween(0, 4, 50, 4);
        }, 50, 58);
    }

    createEnemy(type, x, y) {
        this.nameIndex += 1;

        const enemy = this.add.sprite(x, y, "enemy_" + type);

        Object.assign(enemy, this.enemyStats[type]);

        const makeBox = (size, color, alpha) => this.debugHitboxes
            ? this.add.rectangle(x, y, size, size, color, alpha).setDepth(2)
            : this.add.zone(x, y, size, size).setDepth(2);

        if (type == "tanker") {
            // Два хитбокса: маленький для стен, большой для снарядов
            enemy.hitbox1 = makeBox(enemy.wallSize, 0x00ff00, 0.35);
            enemy.hitbox2 = makeBox(enemy.hitSize, 0xff0000, 0.25);

            enemy.moveBox = enemy.hitbox1;

            this.wallBoxes.add(enemy.hitbox1);
            this.hitBoxes.add(enemy.hitbox2);

            // hitbox2 физикой не двигается, только следует за танкером
            enemy.hitbox2.body.moves = false;
        } else {
            // Один хитбокс на всё
            enemy.hitbox = makeBox(enemy.boxSize, 0x00ff00, 0.35);

            enemy.moveBox = enemy.hitbox;

            this.wallBoxes.add(enemy.hitbox);
            this.hitBoxes.add(enemy.hitbox);
        }

        enemy.boxes = [enemy.hitbox, enemy.hitbox1, enemy.hitbox2]
            .filter(Boolean);
        enemy.boxes.forEach(box => { box.enemyRef = enemy; });

        // Умер враг — убираем и его хитбоксы
        enemy.once("destroy", () => {
            enemy.boxes.forEach(box => box.destroy());
        });

        // Запас по радиусу для проверки "пролезет ли всё тело"
        enemy.clearance = (enemy.wallSize || enemy.boxSize) / 2 + 2;

        this.enemies.add(enemy);

        enemy.knockback = false;
        enemy.typeOf = type;
        enemy.movePhase = "stand";
        enemy.setPosition(x, y);
        enemy.name = this.nameIndex;
        enemy.setDepth(2);
        enemy.shootCooldown = true;
        enemy.sawPlayer = false;
        enemy.lastKnown = null;
        enemy.lastSeenAt = -Infinity;
        enemy.pathGoal = null;
        enemy.noPathUntil = 0;
        enemy.path = null;
        enemy.pathIdx = 0;
        enemy.nextRepath = 0;
        enemy.directClear = false;
        enemy.forcePathUntil = 0;
        enemy.stuckMs = 0;
        enemy.prevX = x;
        enemy.prevY = y;

        if (this.uiCam) {
            this.uiCam.ignore([enemy, ...enemy.boxes]);
        }

        enemy.shootTimer = this.time.delayedCall(
            enemy.fireRate,
            () => {
                if (enemy.active) {
                    enemy.shootCooldown = false;
                    enemy.shootTimer = null;
                }
            }
        );

        this.enemiesAI(enemy);
        return enemy;
    }

    // Проблема 1: переиспользуем this._ray и this._rect вместо new в цикле
    canSeePlayer(enemy, player, radius = 300) {
        let distance = Phaser.Math.Distance.Between(
            enemy.x, enemy.y,
            player.x, player.y
        );

        if (distance > radius) {
            return false;
        }

        this._ray.setTo(
            enemy.x, enemy.y,
            player.x, player.y
        );

        for (let wall of this.walls.getChildren()) {
            if (!wall.body || !wall.body.enable) continue;

            let body = wall.body;

            this._rect.setTo(
                body.x,
                body.y,
                body.width,
                body.height
            );

            if (Phaser.Geom.Intersects.LineToRectangle(this._ray, this._rect)) {
                return false;
            }
        }

        return true;
    }

    enemiesAI(enemy) {
        enemy.timer = this.time.addEvent({
            delay: 100,
            loop: true,
            callback: () => {
                if (!enemy.active) return;

                const distance = Phaser.Math.Distance.Between(
                    enemy.x, enemy.y,
                    this.player.x, this.player.y
                );

                // Видим игрока: в радиусе и без стен на линии
                enemy.sawPlayer = this.canSeePlayer(
                    enemy, this.player, enemy.detectRange
                );

                // Пролезет ли по прямой всё тело, а не только центр
                enemy.directClear = enemy.sawPlayer &&
                    this.bodyClear(enemy, this.player.x, this.player.y);

                if (enemy.sawPlayer) {
                    enemy.lastSeenAt = this.time.now;
                }

                // Пока не прошло memoryTime после последнего контакта,
                // враг знает точную позицию игрока, даже сквозь стены
                if (this.time.now - enemy.lastSeenAt < this.enemyMemory) {
                    enemy.lastKnown = {
                        x: this.player.x,
                        y: this.player.y
                    };
                }

                // Фаза движения (небольшая зона нечувствительности,
                // чтобы враг не дёргался туда-сюда на границе)
                const band = 30;
                if (distance > enemy.keepDistance + band) {
                    enemy.movePhase = "chase";
                } else if (distance < enemy.keepDistance - band) {
                    enemy.movePhase = "runoff";
                } else {
                    enemy.movePhase = "stand";
                }

                if (
                    enemy.typeOf == "splitter" &&
                    enemy.sawPlayer &&
                    distance < enemy.keepDistance + 100
                ) {
                    enemy.movePhase = "stand";
                    this.shoot(enemy, 0);
                } else if (enemy.typeOf == "shooter" && enemy.sawPlayer) {
                    this.shoot(enemy, 0);

                    if (
                        distance > enemy.keepDistance - 50 &&
                        distance < enemy.keepDistance + 50
                    ) {
                        enemy.movePhase = "stand";
                    }
                } else if (enemy.typeOf == "tanker" && enemy.sawPlayer) {
                    this.shoot(enemy, 0);
                } else if (enemy.typeOf == "turret" && enemy.sawPlayer) {
                    this.shoot(enemy, 0);
                }
            }
        });
    }

    // cfg.turnInput   — ручной поворот (-1..1), для игрока
    // cfg.targetAngle — угол, к которому плавно поворачиваемся, для врагов
    // cfg.targetSpeed — желаемая скорость вдоль взгляда (минус = задним ходом)
    smoothMove(obj, delta, cfg) {
        const {
            turnInput = 0,
            targetAngle = null,
            turnSpeed = 3,   // рад/с
            inertia = 12,    // чем меньше, тем плавнее разгон
        } = cfg;
        let targetSpeed = cfg.targetSpeed || 0;

        const dt = delta / 1000;

        // --- Поворот ---
        if (targetAngle !== null) {
            obj.rotation = Phaser.Math.Angle.Wrap(
                Phaser.Math.Angle.RotateTo(
                    Phaser.Math.Angle.Wrap(obj.rotation),
                    targetAngle,
                    turnSpeed * dt
                )
            );

            // Чем сильнее повёрнут не туда, тем медленнее едем
            const diff = Phaser.Math.Angle.Wrap(targetAngle - obj.rotation);
            targetSpeed *= Math.max(0, Math.cos(diff));
        } else {
            obj.rotation += turnInput * turnSpeed * dt;
        }

        // --- Разгон / торможение ---
        obj.curSpeed = Phaser.Math.Linear(
            obj.curSpeed || 0,
            targetSpeed,
            1 - Math.exp(-inertia * dt)
        );

        if (Math.abs(obj.curSpeed) < 2) obj.curSpeed = 0;

        const body = obj.moveBox ? obj.moveBox.body : obj.body;

        body.setVelocity(
            Math.cos(obj.rotation) * obj.curSpeed,
            Math.sin(obj.rotation) * obj.curSpeed
        );
    }

    bodyClear(enemy, tx, ty) {
        const r = enemy.clearance || 16;
        this._ray.setTo(enemy.x, enemy.y, tx, ty);

        for (const wall of this.walls.getChildren()) {
            if (!wall.body || !wall.body.enable) continue;

            const b = wall.body;
            this._rect.setTo(
                b.x - r, b.y - r,
                b.width + r * 2, b.height + r * 2
            );

            if (Phaser.Geom.Intersects.LineToRectangle(this._ray, this._rect)) {
                return false;
            }
        }

        return true;
    }

    chaseTarget(enemy, delta) {
        let targetAngle = null;
        let targetSpeed = 0;

        const now = this.time.now;
        const isTanker = enemy.typeOf == "tanker";

        // --- Антизастревание ---
        // Приказали ехать, а реально почти не сдвинулись:
        // на ~1.5с отключаем прямой путь и едем по маршруту.
        const dt = Math.max(delta, 1) / 1000;
        const moved = Phaser.Math.Distance.Between(
            enemy.x, enemy.y, enemy.prevX, enemy.prevY
        ) / dt;

        enemy.prevX = enemy.x;
        enemy.prevY = enemy.y;

        const ordered = Math.abs(enemy.curSpeed || 0);

        if (ordered > 30 && moved < ordered * 0.35) {
            enemy.stuckMs += delta;
        } else {
            enemy.stuckMs = 0;
        }

        if (enemy.stuckMs > 350) {
            enemy.stuckMs = 0;
            enemy.forcePathUntil = now + 1500;
            enemy.path = null;
            enemy.nextRepath = 0;
        }

        // Игрока видно, и всё тело проходит по прямой?
        const direct = enemy.directClear && now >= enemy.forcePathUntil;
        const sees = enemy.sawPlayer;

        const driveDirect = () => {
            targetAngle = Phaser.Math.Angle.Between(
                enemy.x, enemy.y,
                this.player.x, this.player.y
            );

            if (enemy.movePhase == "chase") {
                targetSpeed = enemy.speed;
            } else if (enemy.movePhase == "runoff") {
                targetSpeed = -enemy.speed / 2;
            }
        };

        if (sees && (direct || enemy.movePhase != "chase")) {
            driveDirect();

            if (direct) enemy.path = null;
        } else if (enemy.lastKnown) {
            // Видим, но угол мешает телу — или идём к последней точке:
            // едем по маршруту, обходя углы по клеткам
            const wp = this.nextWaypoint(enemy);

            if (wp) {
                const dist = Phaser.Math.Distance.Between(
                    enemy.x, enemy.y, wp.x, wp.y
                );

                targetAngle = Phaser.Math.Angle.Between(
                    enemy.x, enemy.y, wp.x, wp.y
                );

                targetSpeed = enemy.speed * (wp.last ? Math.min(1, dist / 60) : 1);

                if (isTanker && enemy.movePhase == "stand") {
                    targetSpeed = 0;
                }
            } else if (sees) {
                driveDirect();
            }
        }

        this.smoothMove(enemy, delta, {
            targetAngle,
            targetSpeed,
            turnSpeed: 6,
            inertia: 12
        });
    }

    nextWaypoint(enemy) {
        const now = this.time.now;

        const ts = this.tileSize;
        const goalKey =
            Math.floor((enemy.lastKnown.x - this.startX) / ts) + "," +
            Math.floor((enemy.lastKnown.y - this.startY) / ts);

        // Пересчитываем путь только если нет пути, либо прошло время
        // и игрок сменил клетку
        const needPath = !enemy.path ||
            (now >= enemy.nextRepath && goalKey !== enemy.pathGoal);

        if (needPath) {
            // Недавно путь не нашёлся, либо лимит поисков на кадр исчерпан
            if (now < enemy.noPathUntil || this.pathBudget <= 0) {
                if (!enemy.path) return null;
            } else {
                this.pathBudget--;

                enemy.path = this.findPath(
                    enemy.x, enemy.y,
                    enemy.lastKnown.x, enemy.lastKnown.y
                );
                enemy.pathIdx = 0;
                enemy.pathGoal = goalKey;
                enemy.nextRepath = now + 500;

                if (!enemy.path) enemy.noPathUntil = now + 1500;
            }
        }

        if (!enemy.path) {
            enemy.lastKnown = null; // дойти нельзя — забываем
            return null;
        }

        while (enemy.pathIdx < enemy.path.length) {
            const p = enemy.path[enemy.pathIdx];

            if (Phaser.Math.Distance.Between(
                enemy.x, enemy.y, p.x, p.y
            ) < 12) {
                enemy.pathIdx++;
            } else {
                break;
            }
        }

        if (enemy.pathIdx >= enemy.path.length) {
            // Пришли на место — игрока нет, перестаём искать
            enemy.lastKnown = null;
            enemy.path = null;
            return null;
        }

        const p = enemy.path[enemy.pathIdx];

        return {
            x: p.x,
            y: p.y,
            last: enemy.pathIdx === enemy.path.length - 1
        };
    }

    findPath(fx, fy, tx, ty) {
        const ts = this.tileSize;
        const rows = this.map.length;
        const cols = this.map[0].length;

        const sx = Math.floor((fx - this.startX) / ts);
        const sy = Math.floor((fy - this.startY) / ts);
        const gx = Math.floor((tx - this.startX) / ts);
        const gy = Math.floor((ty - this.startY) / ts);

        const inside = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows;
        const free = (x, y) => inside(x, y) && this.map[y][x] !== 1 && this.map[y][x] !== 7;
        const key = (x, y) => y * cols + x;

        if (!inside(sx, sy) || !inside(gx, gy)) return null;
        if (sx === gx && sy === gy) return [{ x: tx, y: ty }];

        const prev = new Map();
        prev.set(key(sx, sy), null);

        const queue = [[sx, sy]];
        const dirs = [
            [1, 0], [-1, 0], [0, 1], [0, -1],
            [1, 1], [1, -1], [-1, 1], [-1, -1]
        ];

        let found = false;

        for (let i = 0; i < queue.length && !found; i++) {
            const [cx, cy] = queue[i];

            for (const [dx, dy] of dirs) {
                const nx = cx + dx;
                const ny = cy + dy;

                if (!free(nx, ny) || prev.has(key(nx, ny))) continue;

                // Диагональ только если обе соседние клетки свободны
                if (dx !== 0 && dy !== 0 &&
                    (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;

                prev.set(key(nx, ny), key(cx, cy));

                if (nx === gx && ny === gy) {
                    found = true;
                    break;
                }

                queue.push([nx, ny]);
            }
        }

        if (!found) return null;

        const path = [];
        const startKey = key(sx, sy);
        let k = key(gx, gy);

        while (k !== null && k !== startKey) {
            path.push({
                x: this.startX + ((k % cols) + 0.5) * ts,
                y: this.startY + (Math.floor(k / cols) + 0.5) * ts
            });
            k = prev.get(k);
        }

        path.reverse();
        path[path.length - 1] = { x: tx, y: ty };

        return path;
    }

    pshoot() {
        this.playSfx(this.punchsfx);
        this.cameraShake(50, 0.02);

        // Снаряд летит туда, куда смотрит танк
        const angle = this.player.rotation;
        const muzzle = 50;

        const projectile = this.add.image(
            this.player.x + Math.cos(angle) * muzzle,
            this.player.y + Math.sin(angle) * muzzle,
            "bowArrow"
        );

        this.particleAdd(200, projectile);

        projectile.name = "sword";
        projectile.setScale(0.5);
        projectile.setRotation(angle + Math.PI / 2);
        projectile.setDepth(0);
        projectile.dmg = 2;

        this.uiCam.ignore(projectile);

        this.physics.add.existing(projectile);
        projectile.body.setSize(40, 40);

        this.physics.velocityFromRotation(
            angle,
            1000,
            projectile.body.velocity
        );

        this.arrowsGroup.add(projectile);

        this.time.delayedCall(3000, () => {
            if (projectile.active) {
                projectile.destroy();
            }
        });
    }

    pdeath() {
        this.player.setAlpha(0);
        this.player.body.setVelocity(0, 0);
        this.player.body.enable = false;
        this.arrow1.setVisible(false);

        this.particleAdd(500, this.player);

        // Отключаем управление, чтобы мёртвый танк не стрелял и не поворачивался
        this.input.off('pointerdown');
        this.input.off('pointermove');
        this.input.off('pointerup');
        this.resetJoystick(1);
        this.resetJoystick(2);
        this.fireBtn.active = false;

        const { width, height } = this.scale;

        const wastedTxt = this.add.text(
            width / 2,
            height / 2,
            "Wasted",
            {
                fontSize: "60px",
                color: "#ff0000",
                fontFamily: "mc"
            }
        ).setOrigin(0.5).setAlpha(0);

        const restartBtn = this.add.rectangle(
            width / 2,
            height / 2,
            width,
            height,
            0x000000,
            0
        ).setInteractive();

        restartBtn.on("pointerdown", () => {
            this.scene.restart({ level: this.level });
        });

        this.inGameUI.add([wastedTxt, restartBtn]);

        this.tweens.add({
            targets: wastedTxt,
            duration: 2000,
            alpha: 1,
            ease: "Power2"
        });
    }

    shoot(name, type) {
        if (this.levelDone || !name.active || name.shootCooldown) return;

        name.shootCooldown = true;
        const scale = this.enemyStats[name.typeOf]["scale"];

        this.tweens.add({
            targets: name,
            duration: 800,
            ease: "Power2",
            scaleX: scale - 0.5,
            scaleY: scale + 0.5,
            onComplete: () => {
                this.tweens.add({
                    targets: name,
                    duration: 100,
                    ease: "Power2",
                    scaleY: scale - 0.5,
                    scaleX: scale + 0.5,
                    onComplete: () => {
                        this.playSfx(this.shootsfx);
                        this.tweens.add({
                            targets: name,
                            duration: 100,
                            ease: "Power2",
                            scale: scale,
                        });
                    }
                });

                if (!name.active || !name) return;

                const angle = Phaser.Math.Angle.Between(
                    name.x,
                    name.y,
                    this.player.x,
                    this.player.y
                );

                const projectile = this.add.image(
                    name.x,
                    name.y,
                    "eball"
                )
                    .setScale(name.bulletSize / 100)
                    .setAngle(Phaser.Math.RadToDeg(angle + Math.PI / 2));

                if (name.typeOf == "shooter" || name.typeOf == "turret") {
                    projectile.setTexture("fireball");
                    projectile.typeOf = "shooter";
                } else if (name.typeOf == "tanker") {
                    projectile.setTexture("fireball");
                    projectile.typeOf = "shooter";
                } else if (name.typeOf == "splitter") {
                    projectile.setTexture("split");
                    projectile.typeOf = "splitter";
                }

                this.uiCam.ignore(projectile);

                this.physics.add.existing(projectile);
                projectile.body.setSize(name.bulletSize + 20, name.bulletSize + 20);

                this.enemyProjGroup.add(projectile);

                this.physics.velocityFromRotation(
                    angle,
                    name.bulletSpeed,
                    projectile.body.velocity
                );

                this.time.delayedCall(3000, () => {
                    if (projectile.active) {
                        projectile.destroy();
                    }
                });

                name.shootTimer = this.time.delayedCall(
                    name.fireRate,
                    () => {
                        if (name.active) {
                            name.shootCooldown = false;
                            name.shootTimer = null;
                        }
                    }
                );
            }
        });
    }

    //--Movement
    update(time, delta) {
        if (this.levelDone) return;

        // Максимум поисков пути за кадр на всех врагов
        this.pathBudget = 1;

        const deadZone = 0.25;

        let drive = 0;
        let turn = 0;

        for (const js of [this.joystick1, this.joystick2]) {
            if (!js.active) continue;

            if (Math.abs(js.dy) > deadZone) drive -= js.dy;
            if (Math.abs(js.dx) > deadZone) turn += js.dx;
        }

        drive = Phaser.Math.Clamp(drive, -1, 1);
        turn = Phaser.Math.Clamp(turn, -1, 1);

        this.smoothMove(this.player, delta, {
            turnInput: turn,
            turnSpeed: 3,
            targetSpeed: drive * this.speed,
            inertia: 12
        });

        // Указатель движения: показывает, куда едет танк.
        // Вектор в системе координат танка: x = вперёд/назад, y = вправо/влево.
        // Медленный поворот = указатель ближе к танку и сильнее сбоку.
        this.indX = Phaser.Math.Linear(this.indX || 0, drive, 0.2);
        // Задним ходом поворот зеркалится: корма уходит в обратную сторону
        const indTurn = drive < 0 ? -turn : turn;
        this.indY = Phaser.Math.Linear(this.indY || 0, indTurn, 0.2);

        const indLen = Math.min(1, Math.hypot(this.indX, this.indY));
        const indAngle = this.player.rotation + Math.atan2(this.indY, this.indX);

        const indDist = 90; // максимальное расстояние от танка
        const cosR = Math.cos(this.player.rotation);
        const sinR = Math.sin(this.player.rotation);

        this.arrow1.x = this.player.x +
            (this.indX * cosR - this.indY * sinR) * indDist;
        this.arrow1.y = this.player.y +
            (this.indX * sinR + this.indY * cosR) * indDist;

        this.arrow1.rotation = indAngle + Math.PI / 2;
        this.arrow1.setAlpha(Phaser.Math.Clamp(indLen * 2, 0, 1));

        // Стрельба (можно зажимать кнопку)
        if (this.fireBtn.active && time >= this.nextFire) {
            this.nextFire = time + this.fireDelay;

            this.pshoot();

            this.tweens.add({
                targets: this.player,
                duration: 60,
                scaleX: 0.7,
                ease: "Power2",
                yoyo: true
            });
        }

        this.enemies.getChildren().forEach((enemy) => {
            if (!enemy.active) return;

            if (enemy.knockback) {
                enemy.curSpeed = 0; // иначе после отбрасывания враг рванёт со старой скоростью
            } else {
                this.chaseTarget(enemy, delta);
            }

            // Спрайт (и hitbox2 у танкера) следуют за основным хитбоксом
            enemy.setPosition(enemy.moveBox.x, enemy.moveBox.y);
            if (enemy.hitbox2) {
                enemy.hitbox2.setPosition(enemy.moveBox.x, enemy.moveBox.y);
            }
        });
    }
}
