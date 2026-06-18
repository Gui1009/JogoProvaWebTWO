const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);


app.use(express.static(__dirname));

const LARGURA = 900;
const ALTURA = 600;
const MAX_PLAYERS = 2;

const players = {};
const bullets = [];
const zombies = [];
const medkits = [];

const game = {
  started: false,
  gameOver: false,
  score: 0,
  time: 0,

  wave: 0,
  waveRestTimer: 0,      
  zombiesToSpawn: 0,     
  spawnTimer: 0
};

function clamp(valor, min, max) {
  return Math.max(min, Math.min(max, valor));
}

function distancia(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function quantidadePlayers() {
  return Object.keys(players).length;
}

function criarPlayer(id) {
  const numero = quantidadePlayers();

  return {
    id,
    x: numero === 0 ? 260 : 640,
    y: 300,
    tamanho: 28,
    hp: 100,
    maxHp: 100,
    color: numero === 0 ? "#3498db" : "#2ecc71",
    angle: 0,
    cooldownTiro: 0,
    cooldownReviver: 0,
    minigun: false,
    input: {
      keys: {},
      mouse: { x: 450, y: 300 },
      shooting: false
    }
  };
}

function resetarPartida() {
  bullets.length = 0;
  zombies.length = 0;
  medkits.length = 0;

  game.started = true;
  game.gameOver = false;
  game.score = 0;
  game.time = 0;

  game.wave = 0;
  game.waveRestTimer = 120;
  game.zombiesToSpawn = 0;
  game.spawnTimer = 0;

  let numero = 0;

  for (const id in players) {
    const p = players[id];

    p.x = numero === 0 ? 260 : 640;
    p.y = 300;
    p.hp = p.maxHp;
    p.cooldownTiro = 0;
    p.cooldownReviver = 0;
    p.minigun = false;
    p.color = numero === 0 ? "#3498db" : "#2ecc71";

    numero++;
  }
}

function criarKitVida() {
  medkits.push({
    x: 70 + Math.random() * (LARGURA - 140),
    y: 70 + Math.random() * (ALTURA - 140),
    r: 16,
    heal: 30
  });
}

function iniciarProximaWave() {
  game.wave++;

 
  game.zombiesToSpawn = 4 + game.wave * 2;
  game.spawnTimer = 0;


  if (medkits.length < 2) {
    criarKitVida();
  }
}

function criarZombie() {
  const lado = Math.floor(Math.random() * 4);

  let x;
  let y;

  if (lado === 0) {
    x = Math.random() * LARGURA;
    y = -30;
  } else if (lado === 1) {
    x = LARGURA + 30;
    y = Math.random() * ALTURA;
  } else if (lado === 2) {
    x = Math.random() * LARGURA;
    y = ALTURA + 30;
  } else {
    x = -30;
    y = Math.random() * ALTURA;
  }

  // melhoria nos zumbis por wave 
  const hp = 30 + (game.wave - 1) * 10;

   
  const speed = 1.1 + Math.min((game.wave - 1) * 0.08, 1.2);

  zombies.push({
    x,
    y,
    tamanho: 26,
    hp,
    maxHp: hp,
    speed,
    attackCooldown: 0
  });
}

function atualizarWaves() {
 
  if (game.waveRestTimer > 0) {
    game.waveRestTimer--;

    if (game.waveRestTimer === 0) {
      iniciarProximaWave();
    }

    return;
  }

  
  if (game.zombiesToSpawn > 0) {
    game.spawnTimer--;

    if (game.spawnTimer <= 0) {
      criarZombie();
      game.zombiesToSpawn--;

      // spaw melhor
      game.spawnTimer = Math.max(18, 55 - game.wave * 2);
    }

    return;
  }

  
  if (zombies.length === 0) {
    game.waveRestTimer = 120; 
  }
}

function atualizarPlayers() {
  for (const id in players) {
    const p = players[id];

    // travar boneco 
    if (p.hp <= 0) continue;

    const keys = p.input.keys || {};
    const mouse = p.input.mouse || { x: p.x, y: p.y };

    let dx = 0;
    let dy = 0;

    if (keys.w) dy--;
    if (keys.s) dy++;
    if (keys.a) dx--;
    if (keys.d) dx++;

    const len = Math.hypot(dx, dy);

    if (len > 0) {
      dx /= len;
      dy /= len;
    }

    p.x += dx * 4;
    p.y += dy * 4;

    p.x = clamp(p.x, p.tamanho / 2, LARGURA - p.tamanho / 2);
    p.y = clamp(p.y, p.tamanho / 2, ALTURA - p.tamanho / 2);

    p.angle = Math.atan2(mouse.y - p.y, mouse.x - p.x);

    if (p.cooldownTiro > 0) {
      p.cooldownTiro--;
    }

    if (p.cooldownReviver > 0) {
      p.cooldownReviver--;
    }

    // cheat secreto da minigun
    if (keys.p) {
      p.minigun = true;
    }

    
    for (let i = medkits.length - 1; i >= 0; i--) {
      const kit = medkits[i];

      if (distancia(p, kit) < p.tamanho / 2 + kit.r) {
        p.hp += kit.heal;

        if (p.hp > p.maxHp) {
          p.hp = p.maxHp;
        }

        medkits.splice(i, 1);
      }
    }

    
    if (keys.f && p.cooldownReviver <= 0) {
      for (const outroId in players) {
        if (outroId === id) continue;

        const outro = players[outroId];

        if (outro.hp <= 0 && distancia(p, outro) < 60) {
          outro.hp = 50;
          p.cooldownReviver = 60;
          break;
        }
      }
    }


    if (p.input.shooting && p.cooldownTiro <= 0) {
      let velocidade = 10;
      let dano = 25;
      let cooldown = 12;
    //minigun 
      if (p.minigun) {
        velocidade = 18;
        dano = 9999;
        cooldown = 2;
      }

      bullets.push({
        x: p.x,
        y: p.y,
        vx: Math.cos(p.angle) * velocidade,
        vy: Math.sin(p.angle) * velocidade,
        r: 5,
        damage: dano,
        dono: id,
        life: 80
      });

      p.cooldownTiro = cooldown;
    }
  }
}

function atualizarBullets() {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];

    b.x += b.vx;
    b.y += b.vy;
    b.life--;

    if (
      b.life <= 0 ||
      b.x < -20 ||
      b.x > LARGURA + 20 ||
      b.y < -20 ||
      b.y > ALTURA + 20
    ) {
      bullets.splice(i, 1);
    }
  }
}

function atualizarZombies() {
  for (let i = zombies.length - 1; i >= 0; i--) {
    const z = zombies[i];

    if (z.attackCooldown > 0) {
      z.attackCooldown--;
    }

    let alvo = null;
    let menorDistancia = Infinity;

    for (const id in players) {
      const p = players[id];

      if (p.hp <= 0) continue;

      const d = distancia(z, p);

      if (d < menorDistancia) {
        menorDistancia = d;
        alvo = p;
      }
    }

    
    if (alvo) {
      const ang = Math.atan2(alvo.y - z.y, alvo.x - z.x); // a funçao math.atan2 transforma a diferença em angulo   

      z.x += Math.cos(ang) * z.speed;
      z.y += Math.sin(ang) * z.speed;

      
      if (distancia(z, alvo) < z.tamanho / 2 + alvo.tamanho / 2) {
        if (z.attackCooldown <= 0) {
          alvo.hp -= 10;
          z.attackCooldown = 30;   // impede dano infinito 

          if (alvo.hp < 0) {
            alvo.hp = 0;
          }
        }
      }
    }

    
    for (let j = bullets.length - 1; j >= 0; j--) {
      const b = bullets[j];

      if (distancia(z, b) < z.tamanho / 2 + b.r) {
        z.hp -= b.damage;
        bullets.splice(j, 1);

        if (z.hp <= 0) {
          zombies.splice(i, 1);
          game.score++;
        }

        break;
      }
    }
  }
}

function verificarGameOver() {
  const ids = Object.keys(players);

  if (ids.length === 0) return;

  const todosMortos = ids.every((id) => players[id].hp <= 0);

  if (todosMortos) {
    game.started = false;
    game.gameOver = true;
  }
}

function loop() {
  if (game.started && !game.gameOver) {
    game.time++;

    atualizarPlayers();
    atualizarBullets();
    atualizarWaves();
    atualizarZombies();
    verificarGameOver();
  }

  io.emit("state", {
    largura: LARGURA,
    altura: ALTURA,
    players,
    bullets,
    zombies,
    medkits,
    game,
    connected: quantidadePlayers()
  });
}

setInterval(loop, 1000 / 60);

io.on("connection", (socket) => {
  if (quantidadePlayers() >= MAX_PLAYERS) {
    socket.emit("salaCheia");
    socket.disconnect();
    return;
  }

  console.log("Jogador entrou:", socket.id);

  players[socket.id] = criarPlayer(socket.id);

  socket.emit("init", {
    id: socket.id
  });

  socket.on("input", (input) => {
    if (players[socket.id]) {
      players[socket.id].input = input;
    }
  });

  socket.on("startGame", () => {
    if (quantidadePlayers() === 2) {
      resetarPartida();
    }
  });

  socket.on("disconnect", () => {
    console.log("Jogador saiu:", socket.id);
    delete players[socket.id];

    game.started = false;
    game.gameOver = false;
    game.wave = 0;
    game.waveRestTimer = 0;
    game.zombiesToSpawn = 0;

    bullets.length = 0;
    zombies.length = 0;
    medkits.length = 0;
  });
});

server.listen(3000, () => {
  console.log("Servidor rodando em: http://localhost:3000/zumbi.html");
});