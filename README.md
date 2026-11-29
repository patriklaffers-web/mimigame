# Mimi Poker

Texas Hold'em (No-Limit) pre viacerých hráčov v prehliadači — 2 až 9 hráčov pri stole, hrá sa cez internet alebo na spoločnej Wi-Fi.

## Spustenie

```bash
npm install
npm start
```

Otvor <http://localhost:3000>, zadaj meno a **založ stôl**. Kamarátom pošli odkaz (tlačidlo 📋) alebo 4-miestny kód stola. Keď sú aspoň dvaja, zakladateľ klikne **Rozdať karty**; ďalšie hry sa rozdávajú automaticky.

Port sa dá zmeniť: `PORT=8080 npm start`.

### Hra na jednej Wi-Fi
Spusti server na počítači a ostatní otvoria `http://<IP-adresa-počítača>:3000` (IP zistíš cez `ipconfig` / `ifconfig`).

### Hra cez internet
Nasaď na ľubovoľný hosting pre Node.js s podporou WebSocketov (napr. Render, Railway, Fly.io) — štartovací príkaz je `npm start`, port sa berie z premennej `PORT`.

## Čo vie
- blindy, dorovnanie, čakanie, navýšenie (posuvník, ½ banku, bank), all-in
- vedľajšie banky (side pots), delenie banku pri remíze
- vyhodnotenie všetkých kombinácií, zvýraznenie víťaznej päťky
- časový limit 30 s na ťah (potom automaticky čaká / zloží)
- znovupripojenie po obnovení stránky, dokúpenie žetónov, chat
- nastaviteľné blindy a počiatočné žetóny, mobilné rozloženie

## Testy
```bash
npm test
```
