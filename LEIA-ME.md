# 🎟️ Site de Rifa (GitHub Pages + Firebase)

500 números · 1 número = R$ 5,00 · 3 números = R$ 10,00

- **GitHub Pages** hospeda as páginas (grátis).
- **Firebase Realtime Database** guarda os pedidos e avisa todos os celulares na hora (grátis).

Enquanto o Firebase não estiver configurado, o site roda em **modo demonstração**
(dados só no seu navegador; admin entra com qualquer e-mail e senha `admin123`).

## Passo a passo do Firebase (uma vez só)
1. Acesse https://console.firebase.google.com → **Adicionar projeto** (pode desligar o Google Analytics).
2. Menu **Build → Realtime Database → Criar banco de dados** → escolha a localização → **Iniciar no modo bloqueado**.
3. Menu **Build → Authentication → Vamos começar → E-mail/senha → Ativar**.
   Depois, aba **Users → Adicionar usuário**: coloque o e-mail e a senha do admin.
4. **Realtime Database → aba Regras**: apague tudo, cole o conteúdo de `database.rules.json`,
   troque as 5 ocorrências de `UID-DO-ADMIN` pelo **UID do usuário** criado no passo 3
   (coluna "UID do usuário" em Authentication → Users) e clique em **Publicar**.
5. **⚙️ Configurações do projeto → Seus apps → ícone Web `</>`** → registre o app →
   copie os valores do `firebaseConfig` para o arquivo `firebase-config.js`.
6. **Authentication → Settings → Domínios autorizados → Adicionar domínio**: `SEU-USUARIO.github.io`.

## Colocar no ar no GitHub Pages
1. Envie estes arquivos para um repositório no GitHub.
2. No repositório: **Settings → Pages → Branch: `main` / `(root)` → Save**.
3. Em 1–2 minutos o site fica em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`
   - Clientes: `.../NOME-DO-REPO/`
   - Admin: `.../NOME-DO-REPO/admin.html`

> GitHub Pages grátis exige repositório **público**. Não tem problema: o código não contém senhas
> (a configuração do Firebase é pública por natureza; quem protege os dados são as regras do passo 4).
> Os nomes e telefones ficam no Firebase, nunca no GitHub.

## Funções
**Cliente:** grade com os 500 números ao vivo (nome de quem comprou, telefone oculto), escolha manual ou 🎲 aleatória,
pedido com nome + WhatsApp, acompanhamento dos próprios pedidos, sorteio ao vivo, 📸 Printar (imagem PNG) e 🖨️ Imprimir.

**Admin:** aprovar/recusar pedidos, cancelar participantes, telefone completo com link pro WhatsApp,
valor arrecadado e a receber, 🎲 sorteio entre números aprovados, histórico, printar e zerar rifa (baixa backup antes).

## Segurança (regras do banco)
- Qualquer pessoa vê os números, nomes e telefone mascarado — nunca o telefone completo.
- Cliente só consegue **criar** reservas em números livres; não altera nem apaga nada de ninguém.
- Só o e-mail do admin aprova, recusa, sorteia e zera.
