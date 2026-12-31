# Paga Pegno! sul telefono — istruzioni semplici

Costo: **0 euro**. Come Angelo di Casa: GitHub costruisce l'app gratis,
tu scarichi il file APK e lo installi. Un passo alla volta, dal telefono.

## I file che contano (ultima versione, 30 dicembre)
Carica **solo questi**, tutti insieme. Se sul telefono hai copie vecchie
con lo stesso nome, usa le ultime che ti ho mandato in chat:

- `App.tsx`
- `app.json`
- `package.json`
- `assets/icon.png` (nella cartella `assets`)
- `.github/workflows/build-apk.yml` (vedi passo 3)

Non cancellare niente e non ripartire da zero. Se il telefono salva un
file come `App (1).tsx` va bene lo stesso: la costruzione usa il più nuovo.

## 1. Crea il repository GitHub (una volta sola)
1. Apri GitHub sul telefono e accedi col tuo account.
2. Tocca **+** in alto, poi **New repository** (Nuovo repository).
3. Nome: `paga-pegno`
4. Scegli **Private** (privato).
5. Tocca **Create repository** (Crea repository).

## 2. Carica i file
Nel repository `paga-pegno`, con **Add file → Upload files**, carica
`App.tsx`, `app.json` e `package.json` nella prima pagina, poi
**Commit changes** (Conferma modifiche).

Per l'icona: **Add file → Create new file**, come nome scrivi
`assets/.gitkeep` e conferma: così nasce la cartella `assets`.
Poi apri la cartella `assets`, tocca **Add file → Upload files**,
carica `icon.png` lì dentro e conferma. Se ti blocchi, manda la
foto a Gigi.

## 3. Metti il file di costruzione (workflow)
1. Nel repository tocca **Add file → Create new file**.
2. Come nome scrivi esattamente: `.github/workflows/build-apk.yml`
   (scrivendo le barre `/` GitHub crea le cartelle da solo).
3. Incolla dentro tutto il contenuto del file `build-apk.yml`
   che ti ho mandato in chat.
4. Tocca **Commit changes**.

Se GitHub traduce le parole in italiano e qualcosa non torna,
tocca **Mostra originale** nel browser: i nomi veri sono in inglese.

## 4. Aspetta la costruzione verde
1. Tocca la scheda **Actions** (Azioni) del repository.
2. La costruzione parte da sola a ogni caricamento su `main`.
   Ci mette circa 10-15 minuti.
3. Quando vedi la **spunta verde**, è pronta.
   Se vedi una **X rossa**, fai una foto dello schermo e mandala a Gigi:
   ti mando il file corretto intero da incollare, senza cercare righe.

## 5. Scarica e installa l'app
1. In **Actions** tocca la costruzione verde più recente.
2. Scorri fino a **Artifacts** (in italiano può uscire **Reperti**).
3. Tocca **paga-pegno-apk** per scaricarlo.
4. Apri il file scaricato e dentro trovi `app-release.apk`: toccalo.
5. Se Android chiede il permesso di installare, accettalo per il browser
   o per l'app File: è normale per le app fuori da Google Play.
6. Tocca **Installa**. Fine: **Paga Pegno!** è sul telefono con la ruota
   come icona.

Per gli aggiornamenti futuri: carica il nuovo `App.tsx` (e `app.json`,
`package.json` e `build-apk.yml` solo se Gigi te li rimanda), aspetta la
costruzione verde, scarica il nuovo APK e installalo sopra il vecchio
con **Aggiorna**: giocatori e conteggi restano.

## Cosa c'è in questa app vera
- Giochi, ruota degli obblighi, dadi, tornei Lega, classifiche
  Amici/Lega/Città/Mondiale, Premium 2,99 €/mese con 3 giorni gratis
  (anteprima: pagamento vero solo con Google Play)
- Dado Pegnetto vivo: occhi e bocca animati, voce umana comica a scelta
  (uomo, donna, bambino buffo, nonno), chiama i giocatori per nome,
  dice "Dai, sbrigati!" a chi è lento e con chi non collabora è un
  pochino grintoso ma sempre comico, mai insulti
- Il dado ascolta la conversazione **solo col consenso di tutti**,
  con spia rossa visibile e spegnimento immediato; commenta solo ogni
  tanto, con calma. Nessuna registrazione salvata
- Giocatori con foto profilo o avatar, bio, scelta beve / non vuole
  bere e allergie rispettate
- Modalità senza alcol e con alcol (solo maggiorenni), massimo 4 shot,
  mai premi in altri shot
- Chi non può bere lo shot sceglie la penitenza: obbligo dell'app
  oppure 3 bicchieri grandi d'acqua, verso il trofeo Campione d'acqua
- Chat con filtro insulti, avvisi 1/3 e 2/3, ban al 3/3; video obbligo
  per TikTok solo a scelta del giocatore, mai obbligatorio

## Cosa resta per il passo successivo
Login vero con email/Facebook/Instagram/TikTok, stanze online tra
telefoni diversi, notifiche vere e pagamento Premium: si collegano
dopo, con server gratuito e Google Play. Prima proviamola con gli
amici su un telefono.
