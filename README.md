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

### Hra cez internet (Render)
1. Na <https://render.com> sa prihlás cez GitHub.
2. **New → Web Service** → vyber repozitár `mimigame` a vetvu, na ktorej je poker.
3. Nastav: Runtime **Node**, Build command `npm install`, Start command `npm start`, plán **Free** → **Deploy**.
4. Po pár minútach dostaneš adresu `https://<názov>.onrender.com` — tú pošli kamarátom.

Alternatívne: **New → Blueprint** a Render si nastavenia načíta zo súboru `render.yaml`.

Pozor: bezplatná služba na Renderi po ~15 min bez návštevy zaspí (prvé otvorenie potom trvá ~1 min) a pri reštarte sa rozohrané stoly stratia.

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
