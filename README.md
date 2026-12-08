# Escape Room — Dia da Matemática (3.º Ciclo)

Sala interativa e colorida com temática de Matemática: **Encontra 3 caixas** (`1`, `2` e `3`), introduz os códigos definidos pelo professor e descobre dentro de cada caixa um **pedaço de papel com uma letra** para abrir a **Porta de Saída**.

## Ficheiros
- `index.html` — Aplicação principal (abre diretamente em qualquer navegador, sem instalação).
- `config.js` — Ficheiro com o código de acesso do professor (`143`), os códigos padrão (`2`, `2`, `4` e `5` dígitos) e as 3 letras reveladas dentro das caixas.
- `styles.css` / `game.js` — Sala realista colorida, fechaduras de latão, papéis revelados e painel de configuração do professor.
- `assets/room-bg.jpg` & `assets/paper-note.jpg` — Arte realista colorida da sala matemática e textura de papel rasgado.

## Como Personalizar os Códigos e Letras
1. Abre `index.html` e clica em **⚙ Configurar Códigos e Letras (Professor)** (ou no botão **⚙ Professor** no topo da sala) e introduz o código **`143`**.
2. Define:
   - **Caixa 1** (2 dígitos) + letra no papel
   - **Caixa 2** (2 dígitos) + letra no papel
   - **Caixa 3** (4 dígitos) + letra no papel
   - **Porta de Saída** (5 dígitos)
3. Clica em **Guardar Configuração** (ou em **Copiar Link com Códigos** para abrir nos computadores dos alunos já com esses códigos).
4. Em alternativa, edita diretamente os valores em `config.js`.
