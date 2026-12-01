# Último Gol ⚽

Futebol multiplayer no navegador para 2 a 4 pessoas, em partidas 1x1 ou 2x2 vistas de cima. Uma pessoa cria a sala, manda o link no grupo e a turma entra pelo celular ou pelo computador.

**A regra que muda tudo:** a cada gol o campo encolhe 10%, até chegar a 60% do tamanho original. A reta final vira um jogo apertado, com tabela na parede e gol de rebote.

- Partidas de 90 segundos. Se o tempo acabar empatado, entra o **gol de ouro**: o próximo gol vence.
- No fim aparece o resultado, e o anfitrião pode chamar a **revanche** na mesma sala ou voltar para a sala e mexer nos times.
- O servidor controla a física, o placar e o cronômetro. Os navegadores só enviam os comandos e desenham o jogo.

## Controles

| | Computador | Celular |
|---|---|---|
| Andar | `W` `A` `S` `D` ou setas | Toque e arraste em qualquer ponto da tela (o joystick aparece onde o dedo encostar) |
| Chutar | `Espaço` | Botão **Chute** |

Segure o chute para carregar a força (o anel amarelo em volta do jogador mostra a carga) e solte perto da bola. A bola sai na direção que vai do jogador para ela. Enquanto carrega, o jogador anda um pouco mais devagar.

Com o celular em pé, o campo gira para ocupar a tela, e o joystick acompanha o giro.

## Rodar no computador

É preciso ter o [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
npm install
npm start
```

O terminal mostra o endereço, por exemplo `http://localhost:3000`.

### Testar em duas abas

1. Abra `http://localhost:3000`, digite um apelido e clique em **Criar sala**.
2. Clique em **Copiar link** e cole o link numa segunda aba (ou numa janela anônima).
3. Na segunda aba, digite outro apelido e clique em **Entrar na sala**.
4. Na primeira aba, clique em **Começar 1x1**.

Só a aba em primeiro plano recebe o teclado. Para controlar os dois jogadores, deixe as duas janelas lado a lado e clique na que quiser usar.

### Testar com celulares na mesma rede Wi-Fi

1. Rode `npm start` no computador. Além do `localhost`, o terminal mostra uma linha **Na mesma rede (celular)** com um endereço como `http://192.168.0.12:3000`.
2. Com o celular **no mesmo Wi-Fi**, abra esse endereço, crie a sala e mande o link de convite para os outros celulares. O link já sai com o endereço da rede.
3. Se não abrir, libere a porta 3000 no firewall do computador (no Windows, aceite o aviso de "permitir acesso" que aparece na primeira vez) e confira se a rede não isola os aparelhos. Redes de visitante costumam isolar.

## Publicar na internet

O jogo precisa de um servidor Node.js ligado o tempo todo, com suporte a **WebSockets**. Por isso o **GitHub Pages não serve**: ele só hospeda arquivos estáticos. O GitHub serve para guardar o código, e um serviço como o Render roda o servidor.

### Render (tem plano gratuito)

1. Suba esta pasta para um repositório no GitHub, **sem** a pasta `node_modules` (o `.gitignore` já cuida disso).
2. Em [render.com](https://render.com), clique em **New → Web Service** e conecte o repositório.
3. Preencha:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health` (opcional)
4. Clique em **Create Web Service**. Em poucos minutos sai um endereço como `https://ultimo-gol.onrender.com`. É esse link que vai para o grupo.

No plano gratuito do Render, o servidor "dorme" depois de um tempo sem uso. A primeira pessoa a abrir o link pode esperar uns 30 a 60 segundos até ele acordar. Depois disso, fica rápido.

### Outras opções

Qualquer hospedagem que rode Node.js e aceite WebSockets funciona, como Railway, Fly.io, Koyeb ou um VPS. O servidor usa a porta da variável de ambiente `PORT` (ou a 3000, se ela não existir).

## Estrutura

```
server.js          servidor: arquivos estáticos, salas, física, placar e cronômetro
public/index.html  telas: início, sala, jogo e resultado
public/style.css   visual
public/client.js   desenho no canvas, controles (teclado e joystick), interpolação e sons
```

## Ajustes rápidos

As regras ficam no começo do `server.js`:

| Constante | O que faz | Padrão |
|---|---|---|
| `DURATION` | duração da partida em segundos | 90 |
| `SHRINK` | quanto o campo encolhe a cada gol | 0.9 (10%) |
| `MIN_SCALE` | menor tamanho possível do campo | 0.6 (60%) |
| `GOAL_HALF` | metade da abertura do gol | 70 |
| `P_SPEED` | velocidade dos jogadores | 230 |
| `KICK_MIN` / `KICK_MAX` | força do chute fraco e do totalmente carregado | 300 / 860 |
| `CHARGE_TIME` | segundos para carregar o chute ao máximo | 0.9 |

Para testar o fim de jogo sem esperar 90 segundos: `UG_DURATION=10 npm start` (no Windows PowerShell: `$env:UG_DURATION=10; npm start`).

## Regras da sala

- No máximo 4 pessoas por sala.
- Com 2 pessoas o jogo é 1x1, com 4 é 2x2. Com 3 não fecha time: chame mais uma ou alguém sai.
- Cada pessoa pode trocar de time na sala, e o anfitrião pode sortear os times. Ao começar, os times são equilibrados automaticamente.
- Se o anfitrião sair, outra pessoa vira anfitriã. Se alguém sair no meio da partida, ela é encerrada e todos voltam para a sala.
- Se a conexão de alguém cair e voltar, o jogo tenta colocar a pessoa de volta na mesma sala.
