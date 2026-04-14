import './style.css';

// ==========================================
// GLOBALS & DOM SETUP
// ==========================================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const videoElement = document.getElementById('input_video');
const cameraStatus = document.getElementById('camera-status');

const hubScreen = document.getElementById('hub-screen');
const gameScreen = document.getElementById('game-screen');
const gameTitle = document.getElementById('current-game-title');
const gameInstructions = document.getElementById('game-instructions');

// User Modifiers
let APP_STATE = 'MENU';
let GLOBALS = { frames: 0, shake: 0 };
let SENSITIVITY = 1.0;
let GAME_SPEED = 1.0;

// Config listeners
document.getElementById('param-sensitivity').addEventListener('input', e => {
    SENSITIVITY = parseFloat(e.target.value);
    document.getElementById('lbl-sens').innerText = SENSITIVITY.toFixed(1);
});
document.getElementById('param-speed').addEventListener('input', e => {
    GAME_SPEED = parseFloat(e.target.value);
    document.getElementById('lbl-speed').innerText = GAME_SPEED.toFixed(1);
});

// Helper de Sensibilidad & CORRECCIÓN DE EJE INVERTIDO
function mapSensX(val) {
    let flipped = 1.0 - val; // IMPORTANTE: Corrige el comportamiento espejo
    let m = ((flipped - 0.5) * SENSITIVITY) + 0.5;
    return Math.max(0, Math.min(1, m));
}
function mapSensY(val) {
    let m = ((val - 0.5) * SENSITIVITY) + 0.5;
    return Math.max(0, Math.min(1, m));
}

// INSTRUCTIONS TEXTS
const INSTRUCTIONS = {
    'FLAPPY': "👉 <b>Aletear:</b> Junta tu dedo pulgar e índice (pellizco) de manera rápida y firme.<br><br>🌟 <b>Dato:</b> Entre más lejos llegues, más acelerará el juego. ¡Atrévete!",
    'PONG': "👉 <b>Movimiento Paletas:</b><br>- Jugador Izquierdo: Mueve tu mano arriba o abajo.<br>- Jugador Derecho: Lo mismo.<br><br>⚡ <b>Dato Divertido:</b> ¡La pelota acelera cada vez que la golpeas! Golpes extremos causan terremotos en pantalla.",
    'SNAKE': "👉 <b>Controles:</b><br>Usa las <b>Flechas del teclado</b> (Arriba, Abajo, Izquierda, Derecha) para mover la serpiente.<br><br>🐍 ¡Atrapa las manzanas para crecer y sumar puntos!",
    'BASKET': "👉 <b>Recolectar:</b> Mueve tu mano abiertamente en horizontal.<br><br>🍎 <b>Evita:</b> ¡Esquiva las bombas negras! Atrapa las Manzanas Doradas para ganar +5 puntos y estallidos mágicos.",
    'DRAW': "👉 <b>Dibujar:</b> Mueve tu dedo índice.<br><br>👉 <b>Borrar:</b> Da un pellizco firme para limpiar.",
    'SPACE': "👉 <b>Nave:</b> De izquierda a derecha.<br>👉 <b>Laser:</b> Haz rápidamente un pellizco para disparar.<br><br>🚀 Atrapa las cajas verdes para activar el <b>Laser Triple Destructor</b>.",
    'DEFENDER': "👉 <b>Mover Escudo:</b> Mueve tu mano horizontalmente de izquierda a derecha.<br><br>🛡️ <b>Misión:</b> Bloquea los ataques enemigos con el escudo. Si caen a la base inferior, pierdes vida.<br>❤️ Atrapa los botiquines (círculos rojos) para recuperar salud. ¡La dificultad aumentará con los puntos!"
};

// ==========================================
// PARTICLE ENGINE & FX
// ==========================================
class ParticleSystem {
    constructor() { this.particles = []; }
    add(x, y, color, count=5, speed=1, gravity=false) {
        for(let i=0; i<count; i++) {
            this.particles.push({ 
                x, y, vx: (Math.random()-0.5)*10*speed, vy: (Math.random()-0.5)*10*speed, 
                gravity, life: 1, color 
            });
        }
    }
    draw() {
        ctx.save();
        for(let i=this.particles.length-1; i>=0; i--) {
            let p = this.particles[i];
            p.x += p.vx * GAME_SPEED; p.y += p.vy * GAME_SPEED; p.life -= 0.03 * GAME_SPEED;
            if(p.gravity) p.vy += 0.5 * GAME_SPEED;
            if(p.life <= 0) { this.particles.splice(i,1); continue; }
            ctx.globalAlpha = p.life; ctx.fillStyle = p.color;
            ctx.beginPath(); ctx.arc(p.x, p.y, Math.random()*4+2, 0, Math.PI*2); ctx.fill();
        }
        ctx.restore();
    }
}
const PARTICLES = new ParticleSystem();

class StarField {
    constructor(w,h) {
        this.stars = []; this.w=w; this.h=h;
        for(let i=0;i<70;i++) this.stars.push({x:Math.random()*w, y:Math.random()*h, s:Math.random()*2+1, v:Math.random()+0.5});
    }
    draw(vertical=true, speedMult=1) {
        ctx.fillStyle="white";
        for(let s of this.stars) {
            if(vertical) { s.y += s.v * GAME_SPEED * speedMult; if(s.y > this.h) s.y = 0; } 
            else { s.x -= s.v * GAME_SPEED * speedMult; if(s.x < 0) s.x = this.w; }
            ctx.globalAlpha = (Math.sin(GLOBALS.frames*0.05 + s.x)+1)/2 * 0.5 + 0.2;
            ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, Math.PI*2); ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
}

function applyScreenShake() {
    if(GLOBALS.shake > 0) {
        let dx = (Math.random()-0.5) * GLOBALS.shake;
        let dy = (Math.random()-0.5) * GLOBALS.shake;
        ctx.translate(dx, dy);
        GLOBALS.shake *= 0.9;
        if(GLOBALS.shake < 0.5) GLOBALS.shake = 0;
    }
}

// ==========================================
// GAME 1: FLAPPY HAND (Con Trails y Aceleración)
// ==========================================
const FLAPPY = {
    w: 800, h: 500, state: 0, bird: null, pipes: [], score: 0, canJump: true, clouds: [], trail: [], speedUp: 1,
    init() {
        canvas.width = this.w; canvas.height = this.h; this.speedUp = 1;
        this.bird = { y: 250, v: 0, angle: 0 }; this.pipes = []; this.score = 0; this.state = 0; this.trail = [];
        this.clouds = [ {x:100,y:50,s:1}, {x:500,y:80,s:0.5}, {x:750,y:40,s:0.8} ];
    },
    jump() {
        if(this.state === 0) { this.state = 1; this.bird.v=-6; PARTICLES.add(80, this.bird.y, "#ffffff", 10); }
        else if(this.state === 2) this.init();
        else { this.bird.v = -7; PARTICLES.add(80, this.bird.y, "#facc15", 15); GLOBALS.shake = 3; }
    },
    handleHand(h) {
        if(!h) return;
        const dist = Math.sqrt(Math.pow(h[4].x - h[8].x, 2) + Math.pow(h[4].y - h[8].y, 2));
        if (dist < 0.07 && this.canJump) { this.jump(); this.canJump = false; }
        else if (dist > 0.1) this.canJump = true;
    },
    loop() {
        let grd = ctx.createLinearGradient(0,0,0,this.h); grd.addColorStop(0,"#0ea5e9"); grd.addColorStop(1,"#bae6fd");
        ctx.fillStyle = grd; ctx.fillRect(0,0,this.w,this.h);
        
        ctx.fillStyle="rgba(255,255,255,0.7)";
        for(let c of this.clouds) {
            c.x -= c.s * GAME_SPEED * this.speedUp; if(c.x < -100) c.x = this.w+100;
            ctx.beginPath(); ctx.arc(c.x, c.y, 30, 0, Math.PI*2); ctx.arc(c.x+30, c.y-10, 40, 0, Math.PI*2); ctx.arc(c.x+60, c.y, 30, 0, Math.PI*2); ctx.fill();
        }

        if(this.state === 1) {
            this.speedUp = 1 + (this.score * 0.05); // Aumenta 5% de vel por punto
            
            this.bird.v += 0.4 * GAME_SPEED; this.bird.y += this.bird.v * GAME_SPEED; 
            this.bird.angle = Math.min((this.bird.v/10)*Math.PI/2, Math.PI/2);
            
            // Trail logic
            this.trail.push({x: 80, y: this.bird.y}); if(this.trail.length > 8) this.trail.shift();
            
            if(this.bird.y > this.h - 30) { this.state = 2; PARTICLES.add(80, this.bird.y, "#ef4444", 40); GLOBALS.shake = 15; } 
            
            let currentSpawnGap = Math.max(40, Math.floor(120 / (GAME_SPEED * this.speedUp)));
            if(GLOBALS.frames % currentSpawnGap === 0) this.pipes.push({ x: this.w, y: -Math.random()*250, pas: false });
            
            for(let p of this.pipes) {
                p.x -= 4 * GAME_SPEED * this.speedUp; let bottomY = p.y + 400 + 170; 
                if(80+15>p.x && 80-15<p.x+70 && (this.bird.y-15<p.y+400 || this.bird.y+15>bottomY)) { this.state = 2; PARTICLES.add(80, this.bird.y, "#facc15", 30); GLOBALS.shake=15;}
                if(p.x < 80 && !p.pas) { this.score++; p.pas=true; PARTICLES.add(80, this.bird.y, "#34d399", 20); }
            }
        }
        
        for(let p of this.pipes) {
            let grdPipe = ctx.createLinearGradient(p.x, 0, p.x+70, 0); grdPipe.addColorStop(0,"#22c55e"); grdPipe.addColorStop(1,"#166534");
            ctx.fillStyle = grdPipe; ctx.fillRect(p.x, p.y, 70, 400); ctx.fillRect(p.x, p.y+400+170, 70, 400);
            ctx.strokeStyle = "#064e3b"; ctx.lineWidth=4; ctx.strokeRect(p.x, p.y, 70, 400); ctx.strokeRect(p.x, p.y+400+170, 70, 400);
        }
        
        ctx.fillStyle = "#166534"; ctx.fillRect(0, this.h-30, this.w, 30);
        ctx.fillStyle = "#4ade80"; ctx.fillRect(0, this.h-30, this.w, 5);

        PARTICLES.draw();
        
        // Render Trail
        for(let i=0; i<this.trail.length; i++) {
            let t = this.trail[i]; ctx.fillStyle = `rgba(250, 204, 21, ${i/this.trail.length * 0.5})`;
            ctx.beginPath(); ctx.arc(t.x - (this.trail.length-i)*5, t.y, 10, 0, Math.PI*2); ctx.fill();
        }

        ctx.save(); ctx.translate(80, this.bird.y); ctx.rotate(this.bird.angle||0);
        ctx.fillStyle = "#facc15"; ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = "white"; ctx.beginPath(); ctx.arc(6, -4, 6, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = "black"; ctx.beginPath(); ctx.arc(8, -4, 2, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = "#fb923c"; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(25, 4); ctx.lineTo(10, 8); ctx.fill(); 
        ctx.restore();
        
        ctx.fillStyle="white"; ctx.font="900 60px Outfit"; ctx.strokeStyle="black"; ctx.lineWidth=3;
        ctx.strokeText(this.score, this.w/2-20, 80); ctx.fillText(this.score, this.w/2-20, 80);
        if(this.state===0) { ctx.font="30px Outfit"; ctx.fillText("Pellizca fuerte para saltar", 220, this.h/2); }
        if(this.state===2) { ctx.fillStyle="#ef4444"; ctx.font="50px Outfit"; ctx.fillText("¡CHOCASTE!", 250, this.h/2); ctx.font="20px Outfit"; ctx.fillStyle="white"; ctx.fillText("Pellizca para reintentar", 300, this.h/2+40); }
    }
}

// ==========================================
// GAME 2: PONG NEON (Con Aceleración Progresiva y Shake)
// ==========================================
const PONG = {
    w: 800, h: 500, state: 0, p1y: 200, p2y: 200, s1: 0, s2: 0, ball: null, paddle: 120, trail: [], baseSpeed: 8,
    init() { canvas.width=this.w; canvas.height=this.h; this.s1=0; this.s2=0; this.resetBall(); },
    resetBall() { this.baseSpeed = 8; this.ball = {x:400, y:250, vx:(Math.random()>0.5?this.baseSpeed:-this.baseSpeed), vy:Math.random()*8-4 }; this.state=0; this.trail=[]; setTimeout(()=>{if(APP_STATE==='PONG')this.state=1;}, 1000); },
    handleHand(h1, h2) {
        if(h1) { this.p1y += ((mapSensY(h1[8].y) * this.h - this.paddle/2) - this.p1y) * 0.3; } // Smooth paddle
        if(h2) { this.p2y += ((mapSensY(h2[8].y) * this.h - this.paddle/2) - this.p2y) * 0.3; }
    },
    loop() {
        ctx.fillStyle="rgba(15, 23, 42, 0.4)"; ctx.fillRect(0,0,this.w,this.h); 
        ctx.strokeStyle="rgba(255,255,255,0.1)"; ctx.lineWidth=6; ctx.setLineDash([15,15]); ctx.beginPath(); ctx.moveTo(400,0); ctx.lineTo(400,500); ctx.stroke(); ctx.setLineDash([]);
        
        applyScreenShake();

        if(this.state===1) {
            this.trail.push({x:this.ball.x, y:this.ball.y}); if(this.trail.length>10) this.trail.shift();
            
            this.ball.x += this.ball.vx * GAME_SPEED; this.ball.y += this.ball.vy * GAME_SPEED;
            if(this.ball.y < 12 || this.ball.y > this.h-12) { 
                this.ball.vy *= -1; PARTICLES.add(this.ball.x, this.ball.y, "white", 10); 
                GLOBALS.shake = 3;
            }
            
            let impact = 0;
            if(this.ball.vx < 0 && this.ball.x-12 < 50 && this.ball.x > 30 && this.ball.y > this.p1y && this.ball.y < this.p1y+this.paddle) { 
                this.ball.vx*=-1.08; impact=(this.ball.y-(this.p1y+60))*0.15; this.ball.vy=impact; PARTICLES.add(50, this.ball.y, "#e879f9", 25); 
                GLOBALS.shake = 6 * (Math.abs(this.ball.vx) / 8); 
            }
            if(this.ball.vx > 0 && this.ball.x+12 > this.w-50 && this.ball.x < this.w-30 && this.ball.y > this.p2y && this.ball.y < this.p2y+this.paddle) { 
                this.ball.vx*=-1.08; impact=(this.ball.y-(this.p2y+60))*0.15; this.ball.vy=impact; PARTICLES.add(this.w-50, this.ball.y, "#38bdf8", 25); 
                GLOBALS.shake = 6 * (Math.abs(this.ball.vx) / 8); 
            }
            
            if(this.ball.x < -20) { this.s2++; this.resetBall(); PARTICLES.add(20, this.ball.y, "#ef4444", 60, 2); GLOBALS.shake=15; }
            if(this.ball.x > this.w+20) { this.s1++; this.resetBall(); PARTICLES.add(this.w-20, this.ball.y, "#ef4444", 60, 2); GLOBALS.shake=15; }
        }
        
        for(let i=0; i<this.trail.length; i++) { ctx.fillStyle=`rgba(255,255,255, ${i*0.05})`; ctx.beginPath(); ctx.arc(this.trail[i].x, this.trail[i].y, 12, 0, Math.PI*2); ctx.fill(); }
        
        PARTICLES.draw();
        ctx.shadowBlur = 20;
        ctx.shadowColor = "#e879f9"; ctx.fillStyle="#e879f9"; ctx.beginPath(); ctx.roundRect(30, this.p1y, 20, this.paddle, 10); ctx.fill();
        ctx.shadowColor = "#38bdf8"; ctx.fillStyle="#38bdf8"; ctx.beginPath(); ctx.roundRect(this.w-50, this.p2y, 20, this.paddle, 10); ctx.fill();
        ctx.shadowColor = "white"; ctx.fillStyle="#fff"; ctx.beginPath(); ctx.arc(this.ball.x, this.ball.y, 12, 0, Math.PI*2); ctx.fill();
        
        ctx.shadowBlur = 0;
        ctx.font="bold 80px Outfit"; ctx.fillStyle="rgba(255,255,255,0.1)"; ctx.fillText(this.s1, 150, 100); ctx.fillText(this.s2, 600, 100);
    }
}

// ==========================================
// GAME 3: GOOGLE SNAKE HAND (Mejorado con D-Pad Virtual Estricto)
// ==========================================
const SNAKE = {
    w: 800, h: 500, state: 1, tileSize: 50, snake: [], vx: 1, vy: 0, nextVx: 1, nextVy: 0, foods: [], score: 0, 
    handX: 0.5, handY: 0.5,
    init() {
        canvas.width=this.w; canvas.height=this.h;
        this.snake = []; for(let i=0;i<6;i++) { this.snake.push({x: 5-i, y: 5}); }
        this.vx = 1; this.vy = 0; this.nextVx = 1; this.nextVy = 0;
        this.score=0; this.state=1; this.foods = []; this.handX = 0.5; this.handY = 0.5;
        for(let i=0; i<3; i++) this.spawnFood(); 
    },
    spawnFood() { this.foods.push({x: Math.floor(Math.random()*16), y: Math.floor(Math.random()*10) }); },
    handleHand(h1) {
        // Obsoleto: ahora usa teclado
    },
    handleKey(e) {
        if(this.state !== 1) return;
        
        // Evita desplazamiento de ventana al usar flechas
        if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].indexOf(e.key) > -1) {
            e.preventDefault();
        }

        if(e.key === "ArrowUp" && this.vy !== 1) { this.nextVx = 0; this.nextVy = -1; }
        else if(e.key === "ArrowDown" && this.vy !== -1) { this.nextVx = 0; this.nextVy = 1; }
        else if(e.key === "ArrowLeft" && this.vx !== 1) { this.nextVx = -1; this.nextVy = 0; }
        else if(e.key === "ArrowRight" && this.vx !== -1) { this.nextVx = 1; this.nextVy = 0; }
    },
    loop() {
        for(let i=0; i<16; i++) {
            for(let j=0; j<10; j++) {
                ctx.fillStyle = (i+j)%2 === 0 ? "#aad751" : "#a2d149";
                ctx.fillRect(i*this.tileSize, j*this.tileSize, this.tileSize, this.tileSize);
            }
        }
        
        applyScreenShake();

        // 2. LÓGICA DE MOVIMIENTO DE REJILLA ESTRICTO
        let logicSpeedMod = Math.max(2, Math.floor(15 / GAME_SPEED));
        if (this.state === 1 && GLOBALS.frames % logicSpeedMod === 0) {
            
            // Asigna los vectores calculados solo durante el salto de cuadro
            this.vx = this.nextVx;
            this.vy = this.nextVy;

            let head = {x: this.snake[0].x + this.vx, y: this.snake[0].y + this.vy};
            
            if(head.x >= 16) head.x = 0; if(head.x < 0) head.x = 15;
            if(head.y >= 10) head.y = 0; if(head.y < 0) head.y = 9;

            this.snake.unshift(head);
            
            let ate = false;
            for(let i=0; i<this.foods.length; i++) {
                if(head.x === this.foods[i].x && head.y === this.foods[i].y) {
                    this.score++; this.foods.splice(i,1); this.spawnFood(); 
                    PARTICLES.add(head.x*50+25, head.y*50+25, "#facc15", 30, 2);
                    GLOBALS.shake = 3;
                    ate = true; break;
                }
            }
            if(!ate) this.snake.pop();
            
            for(let i=1; i<this.snake.length; i++) {
                if(head.x === this.snake[i].x && head.y === this.snake[i].y) { this.state = 2; GLOBALS.shake=15; }
            }
        }

        PARTICLES.draw();

        // 4. RENDER DE MANZANAS
        for(let f of this.foods) {
            let fx = f.x*this.tileSize + 25; let fy = f.y*this.tileSize + 25;
            ctx.fillStyle = "#e7471d"; ctx.beginPath(); ctx.arc(fx, fy+2, 14, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = "#ff6a42"; ctx.beginPath(); ctx.arc(fx - 4, fy - 2, 4, 0, Math.PI*2); ctx.fill();
            ctx.strokeStyle = "#804825"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(fx, fy-12); ctx.lineTo(fx+4, fy-18); ctx.stroke();
            ctx.fillStyle = "#5c9f28"; ctx.beginPath(); ctx.ellipse(fx+10, fy-14, 6, 3, Math.PI/4, 0, Math.PI*2); ctx.fill();
        }

        // 5. RENDER DE SERPIENTE
        ctx.strokeStyle = "#2553d1"; ctx.lineWidth = 32; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.beginPath();
        for(let i=0; i<this.snake.length; i++) {
            let sx = this.snake[i].x*this.tileSize + 25; let sy = this.snake[i].y*this.tileSize + 25;
            if(i===0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.stroke();

        ctx.strokeStyle = "#437ff8"; ctx.lineWidth = 26; ctx.stroke();
        ctx.save();
        ctx.translate(this.snake[0].x*this.tileSize + 25, this.snake[0].y*this.tileSize + 25);
        if(this.vx===1) ctx.rotate(0); if(this.vx===-1) ctx.rotate(Math.PI);
        if(this.vy===1) ctx.rotate(Math.PI/2); if(this.vy===-1) ctx.rotate(-Math.PI/2);
        
        ctx.fillStyle = "#1e40a6"; ctx.beginPath(); ctx.arc(12, 0, 8, -Math.PI/2, Math.PI/2); ctx.fill();
        ctx.fillStyle = "white"; ctx.beginPath(); ctx.arc(5, -8, 6, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(5, 8, 6, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle = "black"; ctx.beginPath(); ctx.arc(7, -8, 2.5, 0, Math.PI*2); ctx.fill(); ctx.beginPath(); ctx.arc(7, 8, 2.5, 0, Math.PI*2); ctx.fill();
        ctx.restore();

        ctx.fillStyle="#064e3b"; ctx.font="900 40px Outfit"; ctx.fillText("Manzanas: "+this.score, 20, 50);
        if(this.state===2) { ctx.fillStyle="white"; ctx.font="60px Outfit"; ctx.fillText("MORDISTE TU COLA", 100, this.h/2); }
    }
}

// ==========================================
// GAME 4: BASKET (Dynámic Bombs y Golden Apples)
// ==========================================
const BASKET = {
    w: 800, h: 500, state: 0, basketX: 400, score: 0, apples: [], tX: 400,
    init() { canvas.width=this.w; canvas.height=this.h; this.apples=[]; this.score=0; this.state=1; },
    handleHand(h1) { if(h1) this.tX = mapSensX(h1[8].x) * this.w; },
    loop() {
        ctx.fillStyle="#fdba74"; ctx.fillRect(0,0,this.w,this.h); 
        ctx.fillStyle="#ea580c"; ctx.beginPath(); ctx.arc(this.w/2, 200, 150, 0, Math.PI*2); ctx.fill();
        ctx.fillStyle="#166534"; ctx.fillRect(0,this.h-60,this.w,60); 
        
        applyScreenShake();
        this.basketX += (this.tX - this.basketX) * 0.2; 
        
        if(this.state===1) {
            let spawnChn = 0.04 + (this.score*0.001);
            if(Math.random() < spawnChn * GAME_SPEED) {
                let type = 'normal'; let rnd = Math.random();
                if(rnd < 0.1) type = 'golden'; else if(rnd < 0.25) type = 'bomb';
                this.apples.push({x: Math.random()*(this.w-40)+20, y: -20, v: (3 + Math.random()*2 + (this.score*0.1)), type});
            }
            
            for(let i=this.apples.length-1; i>=0; i--) {
                let a = this.apples[i]; 
                
                if(a.type === 'golden') a.y += a.v * 1.5 * GAME_SPEED; // golden falls faster
                else if(a.type === 'bomb') a.y += a.v * 0.8 * GAME_SPEED;
                else a.y += a.v * GAME_SPEED;

                if(a.y > this.h-90 && a.y < this.h-50 && Math.abs(a.x - this.basketX) < 60) { // CATCH
                    if(a.type === 'bomb') { 
                        this.score = Math.max(0, this.score - 3); PARTICLES.add(a.x, a.y, "#334155", 50, 1.5); GLOBALS.shake = 10;
                    } else if(a.type === 'golden') {
                        this.score += 5; PARTICLES.add(a.x, a.y, "#fcd34d", 50, 2); GLOBALS.shake = 5;
                    } else {
                        this.score++; PARTICLES.add(a.x, a.y, "#facc15", 30);
                    }
                    this.apples.splice(i,1); 
                } else if(a.y > this.h) {
                    if(a.type === 'normal') this.state = 2; // Omitir golden o bombas no te mata
                    else this.apples.splice(i,1);
                } 
            }
        }
        
        for(let a of this.apples) {
            if(a.type === 'bomb') {
                ctx.fillStyle="#1e293b"; ctx.beginPath(); ctx.arc(a.x, a.y, 20, 0, Math.PI*2); ctx.fill();
                ctx.fillStyle="#ef4444"; ctx.beginPath(); ctx.arc(a.x+5, a.y-5, 3, 0, Math.PI*2); ctx.fill(); // chispa mecha
            } else if(a.type === 'golden') {
                ctx.shadowBlur = 10; ctx.shadowColor = "#fcd34d";
                ctx.fillStyle="#fbbf24"; ctx.beginPath(); ctx.arc(a.x, a.y, 20, 0, Math.PI*2); ctx.fill();
                ctx.fillStyle="#fef08a"; ctx.beginPath(); ctx.arc(a.x-4, a.y-4, 5, 0, Math.PI*2); ctx.fill();
                ctx.shadowBlur = 0;
            } else {
                ctx.fillStyle="#ef4444"; ctx.beginPath(); ctx.arc(a.x, a.y, 20, 0, Math.PI*2); ctx.fill();
                ctx.fillStyle="#15803d"; ctx.beginPath(); ctx.arc(a.x, a.y-20, 8, 0, Math.PI*2); ctx.fill(); 
            }
        }
        
        ctx.fillStyle="#78350f"; ctx.beginPath(); ctx.roundRect(this.basketX-60, this.h-80, 120, 40, [10,10,20,20]); ctx.fill();
        
        PARTICLES.draw();
        ctx.fillStyle="#fff"; ctx.font="900 50px Outfit"; ctx.fillText("Frutos: "+this.score, 20, 60);
        if(this.state===2) { ctx.fillStyle="black"; ctx.fillText("PERDISTE UNA NORMAL - Fin", 40, this.h/2); }
    }
}

// ==========================================
// GAME 5: DRAW 
// ==========================================
const DRAW = {
    w: 800, h: 500, lines: [], currentLine: [], canClear: true, hue: 0,
    init() { canvas.width = this.w; canvas.height = this.h; this.lines = []; this.currentLine = []; this.canClear = true; },
    handleHand(h1) {
        if(h1) {
            let x = mapSensX(h1[8].x) * this.w; let y = mapSensY(h1[8].y) * this.h;
            this.currentLine.push({x, y});
            const dist = Math.sqrt(Math.pow(h1[4].x - h1[8].x, 2) + Math.pow(h1[4].y - h1[8].y, 2));
            if (dist < 0.05 && this.canClear) { PARTICLES.add(400,250,"#ffffff",100,5); GLOBALS.shake=10; this.init(); this.canClear = false; }
            else if (dist > 0.08) this.canClear = true;
        } else {
            if(this.currentLine.length > 0) { this.lines.push({path: [...this.currentLine], c: `hsl(${this.hue}, 100%, 60%)`}); this.currentLine = []; }
        }
    },
    loop() {
        ctx.fillStyle="#09090b"; ctx.fillRect(0,0,this.w,this.h);
        applyScreenShake();
        this.hue += 0.5 * GAME_SPEED; 
        ctx.shadowBlur = 15; ctx.lineWidth = 10; ctx.lineCap = "round"; ctx.lineJoin = "round";
        for(let l of this.lines) {
            ctx.strokeStyle = l.c; ctx.shadowColor = l.c;
            ctx.beginPath(); for(let i=0; i<l.path.length; i++) { if(i===0) ctx.moveTo(l.path[i].x, l.path[i].y); else ctx.lineTo(l.path[i].x, l.path[i].y); } ctx.stroke();
        }
        if(this.currentLine.length > 0) {
            let c = `hsl(${this.hue}, 100%, 60%)`; ctx.strokeStyle = c; ctx.shadowColor = c;
            ctx.beginPath(); for(let i=0; i<this.currentLine.length; i++) { if(i===0) ctx.moveTo(this.currentLine[i].x, this.currentLine[i].y); else ctx.lineTo(this.currentLine[i].x, this.currentLine[i].y); } ctx.stroke();
            PARTICLES.add(this.currentLine[this.currentLine.length-1].x, this.currentLine[this.currentLine.length-1].y, c, 1);
        }
        ctx.shadowBlur=0; PARTICLES.draw();
        ctx.fillStyle="rgba(255,255,255,0.3)"; ctx.font="20px Outfit"; ctx.fillText("Apunta para dibujar arcoiris. Pellizca borrar.", 20, 40);
    }
}

// ==========================================
// GAME 6: SPACE DEFENDER (Powerups lasers)
// ==========================================
const SPACE = {
    w: 800, h: 500, state: 0, shipX: 400, lasers: [], enemies: [], items: [], score: 0, canShoot: true, targetX:400, bg: null, power: 0,
    init() { canvas.width=this.w; canvas.height=this.h; this.lasers=[]; this.enemies=[]; this.items=[]; this.score=0; this.power=0; this.state=1; this.bg=new StarField(800,500); },
    handleHand(h1) {
        if(!h1) return;
        this.targetX = mapSensX(h1[8].x) * this.w;
        const dist = Math.sqrt(Math.pow(h1[4].x - h1[8].x, 2) + Math.pow(h1[4].y - h1[8].y, 2));
        if (dist < 0.08 && this.canShoot && this.state===1) { 
            if(this.power > 0) { // Multi Laser
                this.lasers.push({x: this.shipX, y: this.h-50, vx: 0});
                this.lasers.push({x: this.shipX-15, y: this.h-40, vx: -2});
                this.lasers.push({x: this.shipX+15, y: this.h-40, vx: 2});
                this.power--;
            } else {
                this.lasers.push({x: this.shipX, y: this.h-50, vx: 0}); 
            }
            this.canShoot = false; PARTICLES.add(this.shipX, this.h-50, "#38bdf8", 10);
            GLOBALS.shake = 1; // Recoil pequeño
        } else if (dist > 0.1) this.canShoot = true;
    },
    loop() {
        ctx.fillStyle="rgba(2, 6, 23, 0.6)"; ctx.fillRect(0,0,this.w,this.h);
        this.bg.draw();
        
        applyScreenShake();
        this.shipX += (this.targetX - this.shipX) * 0.2; 
        
        if(this.state===1) {
            let enemySpeed = 3 + (this.score*0.05); 
            let spawnMod = Math.max(10, Math.floor((60-Math.floor(this.score*0.5)) / GAME_SPEED));
            if(GLOBALS.frames % spawnMod === 0) 
                 this.enemies.push({x: Math.random()*(this.w-40)+20, y: -40, v: enemySpeed, r:Math.random()*Math.PI, hp: 1});
            
            // Random power up
            if(Math.random() < 0.005 * GAME_SPEED) this.items.push({x: Math.random()*(this.w-40)+20, y:-20});
            
            // Updates
            for(let i=this.items.length-1; i>=0; i--) {
                this.items[i].y += 3 * GAME_SPEED;
                if(this.items[i].y > this.h-30 && Math.abs(this.items[i].x - this.shipX) < 40) {
                    this.power += 15; this.items.splice(i,1); PARTICLES.add(this.shipX, this.h-30, "#4ade80", 40); GLOBALS.shake=5;
                }
            }

            for(let i=this.lasers.length-1; i>=0; i--) {
                this.lasers[i].y -= 15 * GAME_SPEED; 
                this.lasers[i].x += (this.lasers[i].vx || 0) * GAME_SPEED;
                if(this.lasers[i].y < -20) this.lasers.splice(i,1);
            }
            
            for(let i=this.enemies.length-1; i>=0; i--) {
                let e = this.enemies[i]; e.y += e.v * GAME_SPEED; e.r+=0.05*GAME_SPEED;
                if(e.y > this.h) { this.state = 2; PARTICLES.add(400, 250, "#ef4444", 100, 3); GLOBALS.shake=25; continue; }
                
                for(let j=this.lasers.length-1; j>=0; j--) {
                    let l = this.lasers[j];
                    if(Math.abs(e.x - l.x) < 30 && Math.abs(e.y - l.y) < 30) {
                        e.hp--;
                        if(e.hp <= 0) {
                            PARTICLES.add(e.x, e.y, "#f97316", 40, 2); GLOBALS.shake = 3;
                            this.score++; this.enemies.splice(i,1); 
                        }
                        this.lasers.splice(j,1); break;
                    }
                }
            }
        }
        
        ctx.fillStyle="#38bdf8"; ctx.shadowBlur=10; ctx.shadowColor="#38bdf8";
        for(let l of this.lasers) {
            ctx.save(); ctx.translate(l.x, l.y); if(l.vx>0) ctx.rotate(0.2); if(l.vx<0) ctx.rotate(-0.2);
            ctx.fillRect(-3, -20, 6, 25); ctx.restore();
        }
        ctx.shadowBlur=0;
        
        ctx.fillStyle="#4ade80"; // powerups green
        for(let p of this.items) { ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI*2); ctx.fill(); ctx.fillStyle="white"; ctx.fillText("P", p.x-5, p.y+5); ctx.fillStyle="#4ade80"; }
        
        ctx.fillStyle="#a855f7"; 
        for(let e of this.enemies) { 
            ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.r);
            ctx.beginPath(); ctx.moveTo(0, 20); ctx.lineTo(15, -15); ctx.lineTo(-15, -15); ctx.fill(); 
            ctx.restore();
        }
        
        ctx.fillStyle=this.power > 0 ? "#4ade80" : "#e0f2fe"; ctx.beginPath(); ctx.arc(this.shipX, this.h-30, 20, 0, Math.PI, true); ctx.fill();
        ctx.fillStyle="#0284c7"; ctx.fillRect(this.shipX-25, this.h-30, 50, 15);
        ctx.fillStyle="#ef4444"; ctx.fillRect(this.shipX-15, this.h-15, 8, 10); ctx.fillRect(this.shipX+7, this.h-15, 8, 10);
        if(this.state===1) { PARTICLES.add(this.shipX-11, this.h-5, "#facc15", 1, 0.5); PARTICLES.add(this.shipX+11, this.h-5, "#facc15", 1, 0.5); }
        
        PARTICLES.draw();
        ctx.fillStyle="#fff"; ctx.font="900 40px Outfit"; ctx.fillText("Meteoritos: "+this.score, 20, 50);
        if(this.power > 0) { ctx.fillStyle="#4ade80"; ctx.fillText("TRIPLE: "+this.power, 20, 100); }
        if(this.state===2) { ctx.fillStyle="#ef4444"; ctx.font="60px Outfit"; ctx.fillText("INVASIÓN CÓSMICA", this.w/2-250, this.h/2); }
    }
}


// ==========================================
// GAME 7: DEFENDER
// ==========================================
const DEFENDER = {
    w: 800, h: 500, state: 0, shieldX: 400, enemies: [], powerups: [], score: 0, hp: 3, level: 1, targetX: 400, maxHp: 5, bg: null,
    init() { 
        canvas.width=this.w; canvas.height=this.h; 
        this.enemies=[]; this.powerups=[]; this.score=0; this.hp=3; this.level=1; this.state=1; 
        this.bg = new StarField(800, 500); 
    },
    handleHand(h1) {
        if(h1) this.targetX = mapSensX(h1[8].x) * this.w;
    },
    loop() {
        ctx.fillStyle="rgba(15, 23, 42, 0.8)"; ctx.fillRect(0,0,this.w,this.h);
        this.bg.draw(true, 0.5);
        
        applyScreenShake();
        this.shieldX += (this.targetX - this.shieldX) * 0.2; 
        
        if(this.state===1) {
            this.level = 1 + Math.floor(this.score / 15);
            let enemySpeed = 3 + (this.level * 0.5); 
            let spawnMod = Math.max(10, Math.floor(60 / (GAME_SPEED * (1 + this.level*0.15))));
            
            if(GLOBALS.frames % spawnMod === 0) 
                 this.enemies.push({x: Math.random()*(this.w-40)+20, y: -40, v: enemySpeed});
            
            if(Math.random() < 0.005 * GAME_SPEED) 
                 this.powerups.push({x: Math.random()*(this.w-40)+20, y:-20});
            
            for(let i=this.powerups.length-1; i>=0; i--) {
                this.powerups[i].y += 4 * GAME_SPEED;
                if(this.powerups[i].y > this.h-30 && this.powerups[i].y < this.h && Math.abs(this.powerups[i].x - this.shieldX) < 50) {
                    if(this.hp < this.maxHp) this.hp++; 
                    this.powerups.splice(i,1); PARTICLES.add(this.shieldX, this.h-30, "#ef4444", 40); GLOBALS.shake=3;
                } else if(this.powerups[i].y > this.h) {
                    this.powerups.splice(i,1);
                }
            }

            for(let i=this.enemies.length-1; i>=0; i--) {
                let e = this.enemies[i]; e.y += e.v * GAME_SPEED;
                
                if(e.y > this.h-40 && e.y < this.h-5 && Math.abs(e.x - this.shieldX) < 50) {
                    this.score++; PARTICLES.add(e.x, e.y, "#38bdf8", 30, 2); GLOBALS.shake = 2;
                    this.enemies.splice(i,1); 
                } else if(e.y > this.h) { 
                    this.hp--; PARTICLES.add(e.x, this.h-10, "#f97316", 50, 2); GLOBALS.shake=10;
                    this.enemies.splice(i,1); 
                    if(this.hp <= 0) this.state = 2;
                }
            }
        }
        
        for(let p of this.powerups) { 
            ctx.fillStyle="#ef4444"; ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI*2); ctx.fill(); 
            ctx.fillStyle="white"; ctx.font="bold 16px Outfit"; ctx.fillText("+", p.x-5, p.y+5); 
        }
        
        ctx.fillStyle="#fbbf24"; 
        for(let e of this.enemies) { 
            ctx.beginPath(); ctx.moveTo(e.x, e.y+10); ctx.lineTo(e.x-10, e.y-10); ctx.lineTo(e.x+10, e.y-10); ctx.fill(); 
        }
        
        let hpColor = this.hp > 1 ? "#38bdf8" : "#ef4444";
        ctx.fillStyle = hpColor; ctx.shadowBlur=15; ctx.shadowColor = hpColor;
        ctx.beginPath(); ctx.roundRect(this.shieldX-40, this.h-30, 80, 15, 10); ctx.fill();
        ctx.shadowBlur=0;
        
        ctx.fillStyle="#1e293b"; ctx.fillRect(0, this.h-10, this.w, 10);
        
        PARTICLES.draw();
        ctx.fillStyle="#fff"; ctx.font="900 30px Outfit"; 
        ctx.fillText("Nivel: " + this.level, 20, 40);
        ctx.fillText("Puntos: " + this.score, 20, 80);
        ctx.fillStyle="#ef4444"; ctx.fillText("Vida: " + "❤️".repeat(this.hp), this.w-180, 40);
        
        if(this.state===2) { ctx.fillStyle="#ef4444"; ctx.font="60px Outfit"; ctx.fillText("BASE DESTRUIDA", this.w/2-230, this.h/2); }
    }
}

window.addEventListener('keydown', (e) => {
    if(APP_STATE === 'SNAKE') SNAKE.handleKey(e);
});

// ==========================================
// ENGINE ROUTING & EVENT LISTENERS
// ==========================================
const GAMES = { 'FLAPPY': FLAPPY, 'PONG': PONG, 'SNAKE': SNAKE, 'BASKET': BASKET, 'DRAW': DRAW, 'SPACE': SPACE, 'DEFENDER': DEFENDER };

function loop() {
    GLOBALS.frames++;
    if(APP_STATE !== 'MENU' && GAMES[APP_STATE]) GAMES[APP_STATE].loop();
    requestAnimationFrame(loop);
}

document.addEventListener('START_GAME', (e) => {
    APP_STATE = e.detail;
    hubScreen.classList.remove('screen-active'); hubScreen.classList.add('screen-hidden');
    gameScreen.classList.remove('screen-hidden'); gameScreen.classList.add('screen-active');
    
    const titles = { 'FLAPPY': 'Flappy Hand', 'PONG': 'Neon Pong (2P)', 'SNAKE': 'El Gusanito Mágico', 'BASKET': 'Cosecha Ámbar', 'DRAW': 'Pizarra Neón Estelar', 'SPACE': 'Batalla Cósmica', 'DEFENDER': 'Defender' };
    gameTitle.innerText = titles[APP_STATE] || APP_STATE;
    gameInstructions.innerHTML = INSTRUCTIONS[APP_STATE] || "Instrucciones...";
    
    PARTICLES.particles = [];
    if(GAMES[APP_STATE]) GAMES[APP_STATE].init();
});

document.addEventListener('STOP_GAME', () => {
    APP_STATE = 'MENU';
    gameScreen.classList.remove('screen-active'); gameScreen.classList.add('screen-hidden');
    hubScreen.classList.remove('screen-hidden'); hubScreen.classList.add('screen-active');
});

loop();

// ==========================================
// MEDIAPIPE CORE
// ==========================================
function processHandRouting(results) {
    if (APP_STATE === 'MENU') return;
    
    let handsList = [];
    if(results.multiHandLandmarks) {
        for (const l of results.multiHandLandmarks) {
            let tx=0; for(let p of l) tx+=p.x; 
            handsList.push({ landmarks: l, x: tx/l.length });
        }
    }
    
    let p1 = null, p2 = null;
    if (handsList.length === 1) p1 = handsList[0].landmarks;
    else if (handsList.length >= 2) {
        // En espejo, mayor X = Izquierda física de la persona (P1)
        handsList.sort((a,b) => b.x - a.x);
        p1 = handsList[0].landmarks; p2 = handsList[1].landmarks;
    }

    if (APP_STATE === 'PONG') PONG.handleHand(p1, p2);
    else if(GAMES[APP_STATE]) GAMES[APP_STATE].handleHand(p1);
}

const hands = new Hands({locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`});
hands.setOptions({ maxNumHands: 2, modelComplexity: 1, minDetectionConfidence: 0.65, minTrackingConfidence: 0.65 });
hands.onResults(processHandRouting);

const camera = new Camera(videoElement, { onFrame: async () => { await hands.send({image: videoElement}); }, width: 640, height: 480});
camera.start().then(()=>cameraStatus.innerText="IA Lista - ¡Juega!").catch(()=>cameraStatus.innerText="Error");
