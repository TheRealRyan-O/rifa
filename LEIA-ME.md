# 🎟️ Site de Rifa

300 números · 1 número = R$ 5,00 · 3 números = R$ 10,00

## Como rodar
Precisa do Node.js (18 ou mais novo). Nenhuma instalação extra.

```
node server.js
```

- Painel do cliente: http://localhost:3000
- Painel do admin: http://localhost:3000/admin — senha padrão `admin123`

Para trocar a senha (PowerShell):
```
$env:ADMIN_PASSWORD="minhaSenhaForte"; node server.js
```

## Funções
**Cliente**
- Vê os 300 números em tempo real: disponíveis, reservados e comprados, com o nome de quem comprou (telefone oculto, só aparecem os 2 últimos dígitos).
- Escolhe números tocando na grade ou com 🎲 aleatório (1, 3 ou quantidade livre).
- Envia o pedido com nome + WhatsApp → fica "reservado" até o admin aprovar.
- Acompanha o status dos seus pedidos e vê o sorteio ao vivo.
- 📸 Printar: baixa uma imagem PNG com os números disponíveis e comprados. 🖨️ Imprimir: versão para impressora.

**Admin**
- Aprova ou recusa pedidos (recusar libera os números). Pode cancelar participantes aprovados.
- Vê telefone completo com link para WhatsApp, valor arrecadado e a receber.
- 🎲 Rodar sorteio entre os números comprados (aprovados), com animação que aparece também para os clientes.
- Histórico de sorteios, printar, imprimir e zerar a rifa (salva backup).

Os dados ficam salvos em `data.json`.

## Colocar na internet
Para outras pessoas acessarem, hospede em um serviço que rode Node.js (ex.: Render, Railway, uma VPS) ou, para testar na sua rede, use o IP do computador: `http://SEU-IP:3000`.
