import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  AppState,
  Animated,
  Easing,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

// ============================================================
// Paga Pegno! — app vera, un telefono a turno.
// Home stile gioco mobile (disposizione della foto di Amine, grafica
// nostra): barra alta profilo/punti/monete/ingranaggio, dado vivo
// personaggio, tasti grandi Gioca/Ruota fortunata/Sfida del giorno,
// forzieri premi giornalieri veri e menu basso Negozio/Personalizza/
// Home/Amici/Classifiche. Personalizza come nella foto: schede
// Dadi/Sfondi con carte collezionabili, livello, progresso, IN USO
// e Migliora con punti Lega/serata (sblocchi Premium/campione veri).
// Giochi da tavola con obbligo deciso dall'app, voce comica,
// battute senza nomi di artisti, trofeo acqua.
// Regole fisse: senza/con alcol (18+), beve/non beve e allergie
// per giocatore, chi non può bere lo shot sceglie penitenza
// (obbligo dell'app o 3 bicchieri grandi d'acqua), massimo 4 shot,
// nessun premio in shot, livelli pareggiati frenando con acqua e
// pause chi ha bevuto di più, mai facendo bere chi è sobrio.
// Premium scelto da Amine: prova gratuita di 3 giorni, poi
// 2,99 €/mese senza pubblicità, disdetta quando vuoi da Google Play
// (schermata pronta, pagamento vero solo con Google Play; ora la
// prova è locale, salvata sul telefono con la data di inizio).
// Backup cifrato con password: ChaCha20 + chiave da SHA-256 iterato
// (expo-crypto) + controllo integrità SHA-256. Senza password il
// codice resta solo codificato, NON cifrato: l'app lo dice chiaro.
function byteDaTesto(t: string): number[] {
  const b = unescape(encodeURIComponent(t)); const out: number[] = [];
  for (let i = 0; i < b.length; i++) out.push(b.charCodeAt(i));
  return out;
}
function testoDaByte(byte: number[]): string {
  return decodeURIComponent(escape(byte.map((x) => String.fromCharCode(x)).join('')));
}
function byteDaHex(hex: string): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}
function base64DaByte(byte: number[]): string {
  return codificaBackup(testoDaByte(byte));
}
function byteDaBase64(codice: string): number[] {
  return byteDaTesto(decodificaBackup(codice));
}
function chacha20(byte: number[], chiave: number[], nonce: number[]): number[] {
  const costanti = byteDaTesto('expand 32-byte k');
  const parola = (b: number[], o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const ruota = (v: number, n: number) => ((v << n) | (v >>> (32 - n))) >>> 0;
  const out: number[] = [];
  for (let blocco = 0; blocco * 64 < byte.length; blocco++) {
    const stato: number[] = [];
    for (let i = 0; i < 4; i++) stato.push(parola(costanti, i * 4));
    for (let i = 0; i < 8; i++) stato.push(parola(chiave, i * 4));
    stato.push(blocco >>> 0);
    for (let i = 0; i < 3; i++) stato.push(parola(nonce, i * 4));
    const lavoro = [...stato];
    const quarto = (a: number, b: number, c: number, d: number) => {
      lavoro[a] = (lavoro[a] + lavoro[b]) >>> 0; lavoro[d] = ruota(lavoro[d] ^ lavoro[a], 16);
      lavoro[c] = (lavoro[c] + lavoro[d]) >>> 0; lavoro[b] = ruota(lavoro[b] ^ lavoro[c], 12);
      lavoro[a] = (lavoro[a] + lavoro[b]) >>> 0; lavoro[d] = ruota(lavoro[d] ^ lavoro[a], 8);
      lavoro[c] = (lavoro[c] + lavoro[d]) >>> 0; lavoro[b] = ruota(lavoro[b] ^ lavoro[c], 7);
    };
    for (let giro = 0; giro < 10; giro++) {
      quarto(0, 4, 8, 12); quarto(1, 5, 9, 13); quarto(2, 6, 10, 14); quarto(3, 7, 11, 15);
      quarto(0, 5, 10, 15); quarto(1, 6, 11, 12); quarto(2, 7, 8, 13); quarto(3, 4, 9, 14);
    }
    for (let i = 0; i < 16; i++) {
      const v = (lavoro[i] + stato[i]) >>> 0;
      for (let k = 0; k < 4; k++) {
        const pos = blocco * 64 + i * 4 + k;
        if (pos < byte.length) out[pos] = byte[pos] ^ ((v >>> (k * 8)) & 255);
      }
    }
  }
  return out;
}
async function chiaveBackup(password: string, sale: number[]): Promise<number[]> {
  let hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,
    password + ':' + base64DaByte(sale));
  for (let i = 0; i < 2000; i++) {
    hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, hex + ':' + password);
  }
  return byteDaHex(hex);
}
async function cifraBackup(testo: string, password: string): Promise<string> {
  const sale = Array.from(await Crypto.getRandomBytesAsync(16));
  const nonce = Array.from(await Crypto.getRandomBytesAsync(12));
  const chiave = await chiaveBackup(password, sale);
  const cifrato = chacha20(byteDaTesto(testo), chiave, nonce);
  const mac = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,
    base64DaByte(chiave) + ':' + base64DaByte(nonce) + ':' + base64DaByte(cifrato));
  return ['PPENC1', base64DaByte(sale), base64DaByte(nonce), mac.slice(0, 32), base64DaByte(cifrato)].join('.');
}
async function decifraBackup(codice: string, password: string): Promise<string> {
  const parti = codice.trim().split('.');
  if (parti.length !== 5 || parti[0] !== 'PPENC1') throw new Error('formato');
  const sale = byteDaBase64(parti[1]); const nonce = byteDaBase64(parti[2]);
  const cifrato = byteDaBase64(parti[4]);
  const chiave = await chiaveBackup(password, sale);
  const mac = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,
    base64DaByte(chiave) + ':' + base64DaByte(nonce) + ':' + base64DaByte(cifrato));
  if (mac.slice(0, 32) !== parti[3]) throw new Error('password');
  return testoDaByte(chacha20(cifrato, chiave, nonce));
}

// Chat di partita a un telefono: i giocatori chattano e mandano
// emoji grandi che volano sullo schermo durante i giochi; tra
// telefoni diversi la chat si sincronizza con online/account.
// Profilo giocatore: foto dalla galleria (ridotta, salvata solo sul
// telefono in AsyncStorage) oppure avatar emoji + colore, e bio breve.
// Foto e bio si vedono in giocatori, classifiche e chat.
// Lingue e Online: ogni giocatore sceglie la sua lingua, l'app ricorda
// la lingua principale e la schermata Online è pronta per cercare
// partite con persone che parlano la stessa lingua (matchmaking vero
// con server gratuito e account email, nessun dato finto come vero).
// Account/Registrazione: Continua con Facebook, Instagram, TikTok o email.
// Ora salviamo solo il profilo pronto sul telefono (email/nome/bio/
// lingua): login vero si collega con app sviluppatore Meta/TikTok +
// server gratuito alla pubblicazione, foto importabile col permesso.
// Torneo settimanale Lega: settimana lunedì-domenica con conto alla
// rovescia, iscrizione dei giocatori presenti, tabellone a eliminazione,
// campione settimanale con corona e punti Lega extra salvati sul
// telefono, storico dei campioni e lingua del torneo. Mai punti per bere.
// Trofeo grande del campione settimanale: 1 mese Premium gratuito locale
// (30 giorni, niente pubblicità e contenuti Premium), più dadi
// personalizzati e sfondi belli sbloccabili per campione/Premium.
// Su Google Play il mese gratis sarà vero; mai premio in shot.
// Tutte e 5 le aggiunte scelte da Amine: 1) Video obbligo per TikTok
// SEMPRE A SCELTA: registrare/postare è facoltativo, consenso chiaro
// prima di registrare e prima di condividere, mai obbligatorio per
// giocare o pagare il pegno. 2) Amici e inviti locali con codice/testo
// pronto da condividere. 3) Centro notifiche locale (push vere con
// server). 4) Pacchetti a tema Capodanno/estate/Halloween con obblighi
// e quiz selezionabili. 5) Regali virtuali animati in chat.
// Secondo gruppo "tutti e 5" scelto da Amine: 1) Coppie/squadre
// 2 contro 2 e squadre più grandi, chi perde paga pegno insieme e
// punti squadra. 2) Obblighi creati dai giocatori, mescolati con
// quelli normali, salvati sul telefono, filtro parole cattive base.
// 3) Sfida giornaliera diversa ogni giorno, punti Lega extra una
// volta al giorno e serie di giorni. 4) Profilo medaglie da
// vittorie/obblighi/acqua/tornei/chat/regali. 5) Modalità festa
// grande fino a 20 giocatori, nomi rapidi e turni rapidi.
// Mai punti o premi per bere.
// Gruppo unicità scelto da Amine ("Tutti e 5"): 1) Voce comica che
// prende in giro col nome, frasi divertenti mai offensive, quando uno
// perde, paga pegno o vince. 2) Città contro città: ogni giocatore
// sceglie la città, punti e classifica città locali su questo telefono,
// online vero tra città con server gratuito e account. 3) Obbligo
// segreto: uno solo lo vede, gli altri indovinano tra le opzioni e chi
// indovina prende punti Lega. 4) Ruota della vergogna: corona buffa sul
// perdente/avatar e scheda condivisibile SOLO se vuole, con consenso.
// 5) Serata a tema automatica: l'app sceglie tema, giochi consigliati,
// pacchetto obblighi e musica/ritmo con voce comica. Mai premi per bere,
// foto/video solo a scelta del giocatore.
// Gruppo mascotte scelto da Amine ("Tutti e 5"): 1) Mascotte buffa
// animata che parla, ride e commenta la partita con voce comica, nome
// a scelta tra le proposte. 2) Verità o Obbligo estrema a livelli
// Leggero/Folle/Follissimo, sempre sicura: mai pericolosa, mai alcol
// obbligato. 3) Classifica famiglie: ogni giocatore sceglie la sua
// famiglia e i punti fanno salire la famiglia. 4) Obbligo del giorno
// mondiale: stesso obbligo per tutti oggi, scelto dalla data.
// 5) Modalità senza telefono: telefono in mezzo al tavolo, l'app parla
// a voce turni e obblighi, schermo semplice con bottoni grandi.
// Mai punti o premi per bere.
// Gruppo coppia/premi scelto da Amine ("Tutti e 5"): 1) Modalità coppia
// romantica e divertente per due, verità/obblighi dolci e sicuri.
// 2) Ruota premi giornaliera: una volta al giorno punti Lega oppure
// dado/sfondo speciale sbloccato per 24 ore. 3) Sfida 1 contro 1
// mondiale stessa lingua: schermata pronta e onesta, online vero con
// server gratuito/account; intanto sfida locale o con un amico presente.
// 4) Compleanno speciale: festeggiato, torta, coriandoli, voce e
// obblighi dolci per gli altri. 5) Bambini e famiglia: modalità sicura
// zero alcol, obblighi e quiz dolci per tutti. Mai premi per bere.
// Profilo da solo: schermata separata con foto/avatar, nome, bio,
// città, paese, sesso facoltativo, data di nascita facoltativa e
// privata (età calcolata, 18+ per la modalità alcol se presente),
// lingua, famiglia, medaglie/statistiche e dadi/sfondi scelti.
// Filtro chat insulti/parole cattive (italiano + inglese): livello
// normale copre la parola con le stelle, livello forte blocca il
// messaggio, modalità bambini = filtro massimo sempre. Regola di
// Amine: avviso 1/3, 2/3, al terzo avviso (3/3) il giocatore viene
// BANNATO dalla chat/stanza; contatore salvato sul telefono, sblocco
// solo da impostazioni/host. Segnala/blocca giocatore locale.
// Qualità scelta da Amine ("Tutti e 5"): 1) Prima schermata
// bellissima con logo grande, mascotte e bottone Gioca subito.
// 2) Tutorial breve di circa 30 secondi, saltabile e rivedibile.
// 3) Modalità notte automatica (20:00-07:00) o manuale, colori
// scuri che riposano gli occhi. 4) Suoni e musichetta con voce/toni
// e vibrazione (nessuna nuova dipendenza), interruttore on/off:
// ruota, vittoria, pegno e obbligo fatto hanno il loro effetto.
// 5) Ricerca giochi e preferiti con la stella, salvati sul telefono.
// Bar e locali (2-3-4-5 di Amine): modalità bar/pub tavolo contro
// tavolo, classifica locali/bar per città, modalità viaggio a voce,
// sfide di gruppo al tavolo con punti Lega.
// Tutto locale e onesto: online vero tra locali/città con server dopo.
// Dado vivo scelto da Amine ("tutti e 5"): 1) occhi e bocca veri
// animati (guarda, sbatte le palpebre, ride, si arrabbia buffo).
// 2) Parla col dado: domande scritte o a voce (microfono SOLO col
// consenso) e risposte comiche. 3) Storia della serata raccontata
// dal dado. 4) Dado geloso: se non giocate da un po' vi chiama con
// notifiche locali comiche. 5) Voci del dado a scelta: uomo, donna,
// bambino buffo, nonno (tono/ritmo diversi, voce umana chiara).
// ============================================================
// Versione 0.4.8 — dadi vettoriali ultra-dettagliati SVG:
// gradienti, ombre, luci e texture per stile, nitidi a ogni
// dimensione (scalabili, niente raster sfocato), memoizzati.
// Versione 0.4.7 — modernizzazione: alto contrasto, lettore
// schermo, blocco biometrico se disponibile, dati sensibili in
// SecureStore e backup cifrato con password (ChaCha20+SHA-256).
// Auth vera resta anteprima finché non c'è server/account.
// Versione 0.4.6 — solo dinamiche di gruppo: rimossi i giochi
// non di gruppo da catalogo/Home/modalità/missioni/negozio;
// modalità alcol a pagamento in anteprima (18+, creatore prova).
// Versione 0.4.5 — modernizzazione: interfaccia pulita, prestazioni
// fluide (memo, debounce, cache/dedupe rete, animazioni solo attive
// e ferme con movimento ridotto), sicurezza (mai segreti/log) e
// accessibilità (etichette, target, contrasto, font scaling).
// Versione 0.4.4 — controllo remoto regole/punti/giochi senza
// store: config pubblica Supabase con cache offline, editor solo
// creatore, validazione con limiti e sicurezze NON modificabili
// (max 4 shot, Passa sempre, allergie/non beve, mai punti bere).
// Analytics/telemetria tipo Firebase preparata: errori locali,
// eventi anonimi, consenso privacy, dashboard creatore, invio
// solo a endpoint configurato dal creatore. Nessun dato personale.
// Versione 0.4.3 — condivisione nativa risultati/penalità con
// consenso, invito referral locale e premi anteprima; commenti
// vocali dinamici IA del dado su
// penitenze, sorprese, round, striscia, sfida del giorno e
// riepilogo: stessa voce umana, effetti sonori generati in app
// (voce+vibrazione, nessuna soundboard esterna), fallback comico
// locale se IA spenta/offline. Mai insulti, consensi invariati.
// Versione 0.4.1 — sorprese dal vivo Family/Serata, coda offline,
// salvataggi locali/cloud anteprima, segnalazioni, analytics locali.
// Realtime WebSocket preparato: nessun finto collegato senza server.
// Versione 0.3.9 — correzione sblocco creatore: Math.imul
// (la moltiplicazione normale perdeva precisione e il codice
// giusto veniva rifiutato). Codice semplice di 4 numeri.
// Contenuti concentrati lontano dai bordi (0.3.6):
// margine laterale unico 28, più aria sopra (32) e sotto (152),
// colonna centrata max 560, header/schede/bottoni/griglie rientrati,
// chat/tutorial/FAB a 28 dai bordi. Tasti mai rimpiccioliti.
// Voce del dado più umana (0.3.5) invariata: migliore voce italiana
// naturale del telefono (cache), tono/ritmo umani con piccole
// variazioni, testo pulito prima di parlare (niente emoji/markdown,
// numeri in parole, pause naturali, frasi corte).
// Home essenziale: Gioca, Giochi, Personalizza, Classifiche,
// Impostazioni (ingranaggio in alto a destra). Tutto il resto sta
// in 4 sezioni chiare: Serata, Sfide, Social, Premi. Ogni schermata
// ha lo stesso header: Indietro (alla sua sezione), titolo,
// ingranaggio. Niente menu basso e niente doppioni visivi.
// Regole e funzioni invariate: max 4 shot, niente punti per bere,
// allergie, ban chat al 3° avviso, consensi, dado IA, Personalizza
// Dadi/Sfondi, impostazioni bianco/nero.
// ============================================================

type Player = {
  id: string;
  name: string;
  // Profilo: foto (data URI base64 piccola) oppure avatar emoji+colore, e bio.
  photo: string;
  avatarEmoji: string;
  avatarColor: string;
  bio: string;
  // Lingua del giocatore (codice, es. 'it'): serve per le partite online
  // con persone che parlano la stessa lingua.
  language: string;
  // Città del giocatore per Città contro città (classifica locale).
  city: string;
  // Famiglia del giocatore per la Classifica famiglie (locale).
  family: string;
  // Locale/bar del giocatore per la Classifica locali (locale).
  locale: string;
  // Profilo completo (schermata Profilo da sola): paese libero o da
  // lista, sesso facoltativo, data di nascita facoltativa e privata.
  country: string;
  sex: '' | 'uomo' | 'donna' | 'altro' | 'non-dirlo';
  birthDate: string; // YYYY-MM-DD oppure '' se non messa
  showBirthDate: boolean; // solo se true età/data si vedono agli altri
  drinks: boolean;
  allergies: string;
  shots: number;
  water: number;
  wins: number;
  obblighiFatti: number;
  // Contatori di stagione (Lega): restano anche azzerando la serata.
  stagioneVittorie: number;
  stagioneObblighi: number;
  stagioneAcqua: number;
  stagioneTornei: number;
  // Punti Lega extra (es. campione del Torneo settimanale): mai per bere.
  stagionePuntiExtra: number;
  // Moderazione chat: avvisi per insulti/parole cattive (0-3).
  // Al terzo avviso chatBanned = true: niente più chat/stanza finché
  // l'host non sblocca dalle impostazioni. chatBlocked = bloccato
  // a mano dall'host, chatReports = segnalazioni ricevute.
  chatWarnings: number;
  chatBanned: boolean;
  chatBlocked: boolean;
  chatReports: number;
};

type Screen =
  | 'casa' | 'giochi' | 'dadi' | 'ruota'
  | 'quiz' | 'verita' | 'reazione' | 'torneo' | 'classifica' | 'premium' | 'online' | 'account' | 'amici' | 'video'
  | 'squadre' | 'miei-obblighi' | 'sfida-giornaliera' | 'medaglie' | 'festa'
  | 'voce-comica' | 'citta' | 'obbligo-segreto' | 'vergogna' | 'serata-tema'
  | 'mascotte' | 'verita-estrema' | 'famiglie' | 'obbligo-mondiale' | 'senza-telefono'
  | 'coppia' | 'ruota-premi' | 'sfida-1vs1' | 'compleanno' | 'bambini' | 'profilo'
  | 'bar' | 'locali' | 'viaggio' | 'impostazioni' | 'personalizza'
  | 'serata' | 'sfide' | 'social' | 'premi' | 'modalita' | 'negozio'
  | 'pre-partita' | 'partita' | 'riepilogo' | 'sistema' | 'mazzi';

// --- Navigazione 0.3.1: titoli e Indietro coerenti ovunque ---
// Ogni schermata extra appartiene a UNA sezione (Serata, Sfide,
// Social, Premi); i giochi veri stanno in Giochi. Il bottone
// Indietro dell'header torna sempre alla sezione della schermata.
const TITOLI_SCHERMATA: Record<Screen, string> = {
  casa: 'Giochi', giochi: 'Giochi', personalizza: 'Personalizza',
  classifica: 'Classifiche', impostazioni: 'Impostazioni',
  serata: 'Serata', sfide: 'Sfide', social: 'Social', premi: 'Premi',
  verita: 'Verità o Obbligo', reazione: 'Reazione veloce',
  mascotte: 'Dado che parla', festa: 'Festa grande',
  'serata-tema': 'Serata a tema', 'senza-telefono': 'Senza telefono',
  coppia: 'Modalità coppia', compleanno: 'Compleanno speciale',
  bambini: 'Bambini e famiglia', bar: 'Bar e pub', viaggio: 'Viaggio a voce',
  'miei-obblighi': 'Obblighi vostri', 'voce-comica': 'Voce comica',
  vergogna: 'Ruota della vergogna',
  'sfida-giornaliera': 'Sfida del giorno', torneo: 'Torneo settimanale',
  'obbligo-mondiale': 'Obbligo del giorno', 'obbligo-segreto': 'Obbligo segreto',
  'verita-estrema': 'Verità estrema',
  amici: 'Amici e inviti', online: 'Online', squadre: 'Coppie e squadre',
  citta: 'Città contro città', famiglie: 'Classifica famiglie',
  locali: 'Classifica locali', video: 'Video TikTok', profilo: 'Profilo',
  account: 'Account',
  'ruota-premi': 'Ruota premi', medaglie: 'Medaglie', premium: 'Premium',
  modalita: 'Scegli modalità', negozio: 'Negozio',
  'pre-partita': 'Prima di giocare', partita: 'Partita', riepilogo: 'Riepilogo',
  sistema: 'Salvataggi e rete', mazzi: 'Mazzi di carte',
};
const GENITORE_SCHERMATA: Record<Screen, Screen> = {
  casa: 'casa', giochi: 'casa', personalizza: 'casa', classifica: 'casa',
  impostazioni: 'casa', serata: 'casa', sfide: 'casa', social: 'casa',
  premi: 'casa',
  dadi: 'giochi', ruota: 'giochi', quiz: 'giochi', verita: 'giochi',
  reazione: 'giochi',
  mascotte: 'serata', festa: 'serata', 'serata-tema': 'serata',
  'senza-telefono': 'serata', coppia: 'serata', compleanno: 'serata',
  bambini: 'serata', bar: 'serata', viaggio: 'serata',
  'miei-obblighi': 'serata', 'voce-comica': 'serata', vergogna: 'serata',
  'sfida-giornaliera': 'sfide', torneo: 'sfide', 'sfida-1vs1': 'sfide',
  'obbligo-mondiale': 'sfide',
  'obbligo-segreto': 'sfide', 'verita-estrema': 'sfide',
  amici: 'social', online: 'social', squadre: 'social', citta: 'social',
  famiglie: 'social', locali: 'social', video: 'social', profilo: 'casa',
  account: 'profilo',
  'ruota-premi': 'premi', medaglie: 'premi', premium: 'premi',
  modalita: 'casa', negozio: 'casa',
  'pre-partita': 'modalita', partita: 'modalita', riepilogo: 'casa', sistema: 'social', mazzi: 'serata',
};
type VoceMenu = { screen: Screen; emoji: string; nome: string; descrizione: string };
type SezioneMenu = { id: Screen; emoji: string; nome: string; descrizione: string; voci: VoceMenu[] };
const SEZIONI_MENU: SezioneMenu[] = [
  {
    id: 'serata', emoji: '🎉', nome: 'Serata',
    descrizione: 'Giocatori, shot, modi di serata',
    voci: [
      { screen: 'mascotte', emoji: '🎲', nome: 'Dado che parla', descrizione: 'Parla col dado (anche IA)' },
      { screen: 'festa', emoji: '🎉', nome: 'Festa grande (20)', descrizione: 'Fino a 20 giocatori, turni rapidi' },
      { screen: 'serata-tema', emoji: '🎭', nome: 'Serata a tema', descrizione: 'Tema scelto dall’app' },
      { screen: 'senza-telefono', emoji: '📵', nome: 'Senza telefono', descrizione: 'Tutto a voce, sul tavolo' },
      { screen: 'coppia', emoji: '💕', nome: 'Modalità coppia', descrizione: 'Verità e obblighi dolci' },
      { screen: 'compleanno', emoji: '🎂', nome: 'Compleanno speciale', descrizione: 'Festeggiato, torta e coriandoli' },
      { screen: 'bambini', emoji: '🧸', nome: 'Bambini e famiglia', descrizione: 'Zero alcol, giochi dolci' },
      { screen: 'bar', emoji: '🍻', nome: 'Bar e pub', descrizione: 'Tavolo contro tavolo' },
      { screen: 'viaggio', emoji: '🚗', nome: 'Viaggio a voce', descrizione: 'Gioca parlando' },
      { screen: 'mazzi', emoji: '🃏', nome: 'Mazzi di carte', descrizione: 'Carte vostre per categoria' },
      { screen: 'miei-obblighi', emoji: '✍️', nome: 'Obblighi vostri', descrizione: 'Creati da voi, con filtro' },
      { screen: 'voce-comica', emoji: '🎙️', nome: 'Voce comica', descrizione: 'Battute col nome, mai offensive' },
      { screen: 'vergogna', emoji: '👑', nome: 'Ruota della vergogna', descrizione: 'Corona buffa, solo se vuole' },
    ],
  },
  {
    id: 'sfide', emoji: '⚔️', nome: 'Sfide',
    descrizione: 'Sfida del giorno e torneo',
    voci: [
      { screen: 'sfida-giornaliera', emoji: '🌅', nome: 'Sfida del giorno', descrizione: '1 missione al giorno' },
      { screen: 'torneo', emoji: '🏆', nome: 'Torneo settimanale', descrizione: 'Corona e 1 mese Premium gratis' },
      { screen: 'sfida-1vs1', emoji: '⚔️', nome: 'Sfida 1 contro 1', descrizione: 'Locale o online' },
      { screen: 'obbligo-mondiale', emoji: '🌍', nome: 'Obbligo del giorno', descrizione: 'Lo stesso per tutti, oggi' },
      { screen: 'obbligo-segreto', emoji: '🕵️', nome: 'Obbligo segreto', descrizione: 'Uno lo vede, gli altri indovinano' },
      { screen: 'verita-estrema', emoji: '🚀', nome: 'Verità estrema', descrizione: 'Leggero · Folle · Follissimo' },
    ],
  },
  {
    id: 'social', emoji: '👥', nome: 'Social',
    descrizione: 'Amici, online, squadre',
    voci: [
      { screen: 'amici', emoji: '👥', nome: 'Amici e inviti', descrizione: 'Codice invito e notifiche' },
      { screen: 'online', emoji: '🌍', nome: 'Online', descrizione: 'Chi parla la tua lingua' },
      { screen: 'squadre', emoji: '🤝', nome: 'Coppie e squadre', descrizione: '2 contro 2 e squadre più grandi' },
      { screen: 'citta', emoji: '🏙️', nome: 'Città contro città', descrizione: 'Classifica della tua città' },
      { screen: 'famiglie', emoji: '🏠', nome: 'Classifica famiglie', descrizione: 'Punti di famiglia' },
      { screen: 'locali', emoji: '🏪', nome: 'Classifica locali', descrizione: 'Locali più forti in città' },
      { screen: 'video', emoji: '🎵', nome: 'Video TikTok', descrizione: 'Solo se vuoi. Mai obbligatorio' },
      { screen: 'account', emoji: '👤', nome: 'Account', descrizione: 'Facebook, Instagram, TikTok o email' },
      { screen: 'sistema', emoji: '☁️', nome: 'Salvataggi e rete', descrizione: 'Offline, cloud, segnalazioni' },
    ],
  },
  {
    id: 'premi', emoji: '🎁', nome: 'Premi',
    descrizione: 'Premi di oggi, medaglie e Premium',
    voci: [
      { screen: 'ruota-premi', emoji: '🎡', nome: 'Ruota premi', descrizione: '1 tiro gratis al giorno' },
      { screen: 'medaglie', emoji: '🏅', nome: 'Medaglie', descrizione: 'Vittorie, acqua, tornei' },
      { screen: 'premium', emoji: '💎', nome: 'Premium', descrizione: '3 giorni gratis, no pubblicità' },
    ],
  },
];

// --- 0.4.0 Home a piramide + flusso partita (Amine) ---
// Filtro rapido Family/Serata, tre blocchi (Party/Minigiochi/
// Competitive), pre-partita con regole, partita a round con turno,
// azioni rapide, penalità con timer/riscatto/passa sempre, punti
// base x moltiplicatore di striscia (sconfitta = striscia azzerata).
type BloccoGioco = 'party' | 'mini' | 'competitive';
type GiocoCatalogo = {
  id: Screen; emoji: string; nome: string; blocco: BloccoGioco;
  family: boolean; serata: boolean; regole: string; colori: [string, string];
};
const CATALOGO_GIOCHI: GiocoCatalogo[] = [
  { id: 'ruota', emoji: '🎡', nome: 'Ruota obblighi', blocco: 'party', family: false, serata: true, regole: 'Gira la ruota: chi esce paga pegno. Passa sempre possibile.', colori: ['#8E24AA', '#4A148C'] },
  { id: 'verita', emoji: '🤫', nome: 'Verità o Obbligo', blocco: 'party', family: false, serata: true, regole: 'Scegli verità o obbligo. Niente obbligo? Passa o riscatto lampo.', colori: ['#D81B60', '#880E4F'] },
  { id: 'quiz', emoji: '❓', nome: 'Quiz', blocco: 'party', family: true, serata: true, regole: 'Rispondi giusto e fai punti. Chi sbaglia paga pegno.', colori: ['#F9A825', '#F57F17'] },
  { id: 'obbligo-segreto', emoji: '🕵️', nome: 'Obbligo segreto', blocco: 'party', family: false, serata: true, regole: 'Uno vede l’obbligo, gli altri indovinano. Passa sempre possibile.', colori: ['#37474F', '#102027'] },
  { id: 'vergogna', emoji: '👑', nome: 'Ruota vergogna', blocco: 'party', family: false, serata: true, regole: 'Corona buffa e titolo comico, solo se il giocatore vuole.', colori: ['#FF8F00', '#E65100'] },
  { id: 'festa', emoji: '🎉', nome: 'Festa grande', blocco: 'party', family: true, serata: true, regole: 'Fino a 20 giocatori, turni rapidi col timer.', colori: ['#EC407A', '#880E4F'] },
  { id: 'bambini', emoji: '🧸', nome: 'Bambini e famiglia', blocco: 'party', family: true, serata: false, regole: 'Zero alcol, obblighi dolci e quiz facili per tutti.', colori: ['#26A69A', '#004D40'] },
  { id: 'reazione', emoji: '⚡', nome: 'Reazione veloce', blocco: 'mini', family: true, serata: true, regole: 'Aspetta il verde e tocca subito. Più veloce vince.', colori: ['#5E35B1', '#311B92'] },
  { id: 'dadi', emoji: '🎲', nome: 'Dadi', blocco: 'mini', family: true, serata: true, regole: 'Tira i dadi: numero più alto vince il round.', colori: ['#FB8C00', '#E65100'] },
  { id: 'torneo', emoji: '🏆', nome: 'Tornei', blocco: 'competitive', family: true, serata: true, regole: 'Eliminazione diretta: resta un solo campione.', colori: ['#F9A825', '#E65100'] },
  { id: 'sfida-1vs1', emoji: '⚔️', nome: 'Sfida 1 contro 1', blocco: 'competitive', family: true, serata: true, regole: 'Due giocatori, round rapidi, chi fa più punti vince.', colori: ['#0277BD', '#01579B'] },
  { id: 'squadre', emoji: '🤝', nome: 'Coppie e squadre', blocco: 'competitive', family: true, serata: true, regole: 'Squadre contro squadre: punti insieme.', colori: ['#6D4C41', '#3E2723'] },
  { id: 'verita-estrema', emoji: '🚀', nome: 'Verità estrema', blocco: 'party', family: false, serata: true, regole: 'Scegli il livello e rispondi. Passa sempre possibile.', colori: ['#7B1FA2', '#311B92'] },
  { id: 'coppia', emoji: '💕', nome: 'Modalità coppia', blocco: 'party', family: false, serata: true, regole: 'Verità e obblighi dolci per due. Passa sempre possibile.', colori: ['#EC407A', '#880E4F'] },
  { id: 'serata-tema', emoji: '🎭', nome: 'Serata a tema', blocco: 'party', family: true, serata: true, regole: 'L’app sceglie il tema: tutti in personaggio a turno.', colori: ['#00897B', '#004D40'] },
  { id: 'senza-telefono', emoji: '📵', nome: 'Senza telefono', blocco: 'party', family: true, serata: true, regole: 'Tutto a voce sul tavolo: chi sbaglia paga pegno.', colori: ['#455A64', '#102027'] },
  { id: 'compleanno', emoji: '🎂', nome: 'Compleanno', blocco: 'party', family: true, serata: true, regole: 'Festeggiato al centro, sfide e coriandoli a turno.', colori: ['#F06292', '#AD1457'] },
  { id: 'bar', emoji: '🍻', nome: 'Bar e pub', blocco: 'party', family: false, serata: true, regole: 'Tavolo contro tavolo. Alcol solo a pagamento 18+, passa sempre.', colori: ['#EF6C00', '#BF360C'] },
  { id: 'viaggio', emoji: '🚗', nome: 'Viaggio a voce', blocco: 'mini', family: true, serata: true, regole: 'Sfide a voce in viaggio, senza guardare lo schermo.', colori: ['#039BE5', '#01579B'] },
  { id: 'obbligo-mondiale', emoji: '🌍', nome: 'Obbligo del giorno', blocco: 'mini', family: true, serata: true, regole: 'Lo stesso obbligo per tutti oggi. Passa sempre possibile.', colori: ['#43A047', '#1B5E20'] },
  { id: 'sfida-giornaliera', emoji: '🌅', nome: 'Sfida del giorno', blocco: 'mini', family: true, serata: true, regole: 'Una missione al giorno: completala e fai punti Lega.', colori: ['#FB8C00', '#E65100'] },
];
const BLOCCHI_HOME: { id: BloccoGioco; emoji: string; nome: string; sotto: string }[] = [
  { id: 'party', emoji: '🎉', nome: 'Party Game', sotto: 'Sfide di gruppo' },
  { id: 'mini', emoji: '⚡', nome: 'Minigiochi', sotto: 'Partite veloci' },
  { id: 'competitive', emoji: '🏆', nome: 'Competitive', sotto: 'Tornei e sfide' },
];
// Sfide lampo di riscatto: rifiutare un obbligo non blocca mai la
// partita, si evita la punizione con una prova breve e sicura.
const SFIDE_LAMPO = [
  'Di’ 5 città in 10 secondi',
  'Fai 10 saltelli contando forte',
  'Imita un animale: gli altri indovinano',
  'Di’ l’alfabeto al contrario, o provaci',
  'Tieni l’equilibrio su un piede per 15 secondi',
  'Racconta una barzelletta in 20 secondi',
  'Fai 5 squat dicendo “forza!”',
  'Nomina 5 animali in 10 secondi',
];
const PUNTI_BASE_ROUND = 10;
const ROUND_PARTITA = 5;
// Moltiplicatore di striscia: vittorie di fila = bonus crescente,
// una sconfitta azzera la striscia. Mai punti per bere.
function moltiplicatoreStriscia(striscia: number, cfg: ConfigRemota = CONFIG_DEFAULT) {
  return Math.min(cfg.points.streakMax,
    1 + Math.max(striscia, 0) * cfg.points.streakStep);
}
function testoMoltiplicatore(striscia: number, cfg: ConfigRemota = CONFIG_DEFAULT) {
  const m = moltiplicatoreStriscia(striscia, cfg);
  return `x${Number.isInteger(m) ? m : m.toFixed(1).replace('.', ',')}`;
}
type PartitaStato = {
  giocoId: Screen; round: number; turnoIdx: number; azioniRound: number;
  punti: Record<string, number>; strisce: Record<string, number>;
  strisceMax: Record<string, number>; bonusUsati: Record<string, boolean>;
  premiata: boolean;
};
type PenalitaStato = {
  playerId: string; tipo: 'obbligo' | 'segreto' | 'vergogna';
  testo: string; secondi: number; fase: 'attesa' | 'riscatto';
  sfidaLampo: string;
};

// --- 0.4.4 Controllo remoto (config senza store) ---
// Il creatore aggiorna regole/punti/timer/giochi/annunci da una
// tabella pubblica Supabase; l'app scarica, valida con limiti
// stretti, salva in cache e funziona offline con l'ultima valida.
// SICUREZZE FUORI DALLA CONFIG: max 4 shot, Passa sempre, allergie
// e non beve, mai punti/premi per bere non sono campi accettati:
// anche se il server li manda, vengono ignorati.
type ConfigRemota = {
  version: number; updatedAt: string; announcement: string;
  rulesText: string;
  points: { roundBase: number; obligation: number; redemption: number;
    bonus: number; daily: number; streakStep: number; streakMax: number };
  timers: { penaltySec: number; redemptionSec: number; surpriseSec: number };
  rounds: number; gamesDisabled: string[];
};
const CONFIG_DEFAULT: ConfigRemota = {
  version: 1, updatedAt: '', announcement: '', rulesText: '',
  points: { roundBase: 10, obligation: 5, redemption: 3, bonus: 5,
    daily: 20, streakStep: 0.5, streakMax: 3 },
  timers: { penaltySec: 60, redemptionSec: 30, surpriseSec: 90 },
  rounds: 5, gamesDisabled: [],
};
function numeroConfig(v: any, min: number, max: number, def: number, intero = true) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return def;
  const x = Math.min(max, Math.max(min, n));
  return intero ? Math.round(x) : Math.round(x * 100) / 100;
}
function testoConfig(v: any, max: number) {
  const t = String(v || '').replace(/<[^>]*>/g, ' ')
    .replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim().slice(0, max);
  // Annunci/regole remoti passano dallo stesso filtro contenuti:
  // niente insulti, pericoli o inviti a bere.
  return t && !testoObbligoVietato(t) ? t : '';
}
function pulisciConfigRemota(raw: any): ConfigRemota {
  const r = raw && typeof raw === 'object' ? raw : {};
  const pts = r.points && typeof r.points === 'object' ? r.points : {};
  const tmr = r.timers && typeof r.timers === 'object' ? r.timers : {};
  const idsValidi = new Set(CATALOGO_GIOCHI.map((g) => g.id as string));
  let disattivati = Array.isArray(r.gamesDisabled)
    ? [...new Set(r.gamesDisabled.filter((x: any) => typeof x === 'string' && idsValidi.has(x)))]
    : [];
  // Quiz resta sempre attivo: almeno un gioco Family e Serata.
  disattivati = disattivati.filter((x) => x !== 'quiz').slice(0, CATALOGO_GIOCHI.length - 1);
  return {
    version: numeroConfig(r.version, 0, 1000000, CONFIG_DEFAULT.version),
    updatedAt: String(r.updatedAt || r.updated_at || '').slice(0, 40),
    announcement: testoConfig(r.announcement, 140),
    rulesText: testoConfig(r.rulesText, 220),
    points: {
      roundBase: numeroConfig(pts.roundBase, 0, 100, 10),
      obligation: numeroConfig(pts.obligation, 0, 50, 5),
      redemption: numeroConfig(pts.redemption, 0, 50, 3),
      bonus: numeroConfig(pts.bonus, 0, 50, 5),
      daily: numeroConfig(pts.daily, 0, 200, 20),
      streakStep: numeroConfig(pts.streakStep, 0, 1, 0.5, false),
      streakMax: numeroConfig(pts.streakMax, 1, 5, 3, false),
    },
    timers: {
      penaltySec: numeroConfig(tmr.penaltySec, 10, 300, 60),
      redemptionSec: numeroConfig(tmr.redemptionSec, 10, 180, 30),
      surpriseSec: numeroConfig(tmr.surpriseSec, 30, 600, 90),
    },
    rounds: numeroConfig(r.rounds, 1, 20, 5),
    gamesDisabled: disattivati,
  };
}
// --- 0.4.4 Telemetria anonima (tipo Firebase, preparata) ---
type ErroreLocale = { id: string; messaggio: string; time: number };
type EventoTelemetria = { id: string; tipo: string; dettaglio: string; time: number };
function pulisciTestoErrore(v: any) {
  return String(v || 'Errore')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
    .replace(/https?:\/\/\S+/gi, '[link]')
    .replace(/\s+/g, ' ').trim().slice(0, 180);
}

// --- 0.4.1 Sorprese, offline, cloud, sicurezza, analytics ---
type FrequenzaSorprese = 'rara' | 'normale' | 'spesso';
type Sorpresa = { id: string; emoji: string; titolo: string; testo: string; family: boolean };
const SORPRESE_FAMILY: Omit<Sorpresa, 'id' | 'family'>[] = [
  { emoji: '🥤', titolo: 'Brindisi con acqua!', testo: 'Tutti alzano il bicchiere d’acqua e dicono insieme: alla salute!' },
  { emoji: '👏', titolo: 'Applauso di gruppo', testo: '10 secondi di applauso per chi ha appena giocato.' },
  { emoji: '🐶', titolo: 'Animali insieme', testo: 'Tutti imitano lo stesso animale per 5 secondi.' },
  { emoji: '💛', titolo: 'Complimento lampo', testo: 'Ognuno dice una cosa bella al vicino. Chi vuole passa.' },
  { emoji: '🕺', titolo: 'Balletto seduti', testo: '20 secondi di balletto da seduti, tutti insieme.' },
  { emoji: '😂', titolo: 'Faccia buffa', testo: 'Tutti fanno la faccia più buffa: foto solo se tutti vogliono.' },
];
const SORPRESE_SERATA: Omit<Sorpresa, 'id' | 'family'>[] = [
  { emoji: '🥤', titolo: 'Brindisi con acqua!', testo: 'Brindisi improvvisato solo con acqua. Nessuno deve bere alcol.' },
  { emoji: '👑', titolo: 'Penitenza di gruppo', testo: 'Tutti fanno una posa da re e regine per 10 secondi. Passa sempre.' },
  { emoji: '🎤', titolo: 'Coro lampo', testo: 'Il gruppo canta insieme il ritornello che conosce meglio.' },
  { emoji: '🤫', titolo: 'Segreto gentile', testo: 'Uno racconta una cosa buffa successa a lui. Chi vuole passa.' },
  { emoji: '💃', titolo: 'Ballo di gruppo', testo: '30 secondi di ballo insieme, anche da seduti.' },
  { emoji: '🏆', titolo: 'Titolo comico', testo: 'Il gruppo inventa un titolo comico per il giocatore di turno.' },
];
// Premi referral in anteprima: nessun premio finto già dato.
const PREMI_REFERRAL = [
  { giocatori: 1, premio: '🪙 100 monete' },
  { giocatori: 3, premio: '🎲 Dado speciale' },
  { giocatori: 5, premio: '💎 7 giorni Premium' },
  { giocatori: 10, premio: '👑 Titolo Ambasciatore' },
];
type AzioneCoda = { id: string; tipo: string; dettaglio: string; time: number };
type Segnalazione = { id: string; tipo: string; nome: string; testo: string; time: number; stato: string };
type AnalyticsLocali = { modalita: Record<string, number>; eventi: number; bug: number; sorprese: number; segnalazioni: number };
const ANALYTICS_VUOTI: AnalyticsLocali = { modalita: {}, eventi: 0, bug: 0, sorprese: 0, segnalazioni: 0 };
const PACCHETTI_FREEMIUM = [
  { id: 'alcol-18', emoji: '🍹', nome: 'Modalità alcol 18+', prezzo: '1,99 €', sotto: 'Sblocco alcol solo maggiorenni, max 4 shot' },
  { id: 'sfide-extra', emoji: '🎉', nome: 'Sfide extra Serata', prezzo: '1,99 €', sotto: '100 sorprese e obblighi nuovi' },
  { id: 'family-extra', emoji: '🧸', nome: 'Pacchetto Family', prezzo: '1,99 €', sotto: 'Giochi dolci per tutta la famiglia' },
  { id: 'no-ads', emoji: '🚫', nome: 'Niente pubblicità', prezzo: '2,99 €/mese', sotto: 'Premium: 3 giorni gratis' },
  { id: 'mega', emoji: '💎', nome: 'Mega pacchetto', prezzo: '4,99 €', sotto: 'Sfide, dadi, sfondi e dorsi speciali' },
];
// Codice backup senza librerie: JSON -> base64 UTF-8 sicuro.
function codificaBackup(testo: string): string {
  const bytes = unescape(encodeURIComponent(testo));
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes.charCodeAt(i); const b = i + 1 < bytes.length ? bytes.charCodeAt(i + 1) : 0;
    const c = i + 2 < bytes.length ? bytes.charCodeAt(i + 2) : 0;
    out += alfabeto[a >> 2] + alfabeto[((a & 3) << 4) | (b >> 4)]
      + (i + 1 < bytes.length ? alfabeto[((b & 15) << 2) | (c >> 6)] : '=')
      + (i + 2 < bytes.length ? alfabeto[c & 63] : '=');
  }
  return out;
}
function decodificaBackup(codice: string): string {
  const pulito = codice.replace(/[^A-Za-z0-9+/=]/g, '');
  const alfabeto = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let bytes = '';
  for (let i = 0; i < pulito.length; i += 4) {
    const a = alfabeto.indexOf(pulito[i]); const b = alfabeto.indexOf(pulito[i + 1] || 'A');
    const c = pulito[i + 2] === '=' ? -1 : alfabeto.indexOf(pulito[i + 2] || 'A');
    const d = pulito[i + 3] === '=' ? -1 : alfabeto.indexOf(pulito[i + 3] || 'A');
    if (a < 0 || b < 0) throw new Error('codice');
    bytes += String.fromCharCode((a << 2) | (b >> 4));
    if (c >= 0) bytes += String.fromCharCode(((b & 15) << 4) | (c >> 2));
    if (d >= 0) bytes += String.fromCharCode(((c & 3) << 6) | d);
  }
  return decodeURIComponent(escape(bytes));
}

// Chat di partita (un telefono): storico della serata salvato sul telefono.
type ChatMessage = {
  id: string;
  playerId: string;
  playerName: string;
  playerPhoto?: string;
  playerAvatarEmoji?: string;
  playerAvatarColor?: string;
  playerBio?: string;
  text: string;
  emoji?: string;
  gift?: string;
  time: number;
};

// Profilo account pronto, salvato solo sul telefono finché login vero
// Facebook/Instagram/TikTok/email non è collegato (Meta/TikTok + server).
// Campione del Torneo settimanale Lega, salvato sul telefono.
type WeeklyChampion = {
  weekKey: string; // lunedì della settimana, es. 2026-12-28
  weekStart: number;
  weekEnd: number;
  championId: string;
  championName: string;
  language: string;
  pointsAwarded: number;
  decidedAt: number;
  // Trofeo grande: giorni Premium gratis vinti e scadenza locale del premio.
  premiumDaysAwarded?: number;
  premiumRewardUntil?: number;
};

type AccountProvider = '' | 'facebook' | 'instagram' | 'tiktok' | 'email';
type AccountProfile = {
  provider: AccountProvider;
  email: string;
  name: string;
  bio: string;
  language: string;
  savedAt: number;
};

const MESSAGGI_RAPIDI = [
  '😂 Ahahah!', '🔥 Sei fortissimo!', '🎲 Dai, tocca a te!',
  '😱 Non ci credo!', '🏆 Vince il migliore!', '💧 Acqua per tutti!',
  '🎡 Gira la ruota!', '👏 Bravo!', '😜 Paga pegno!',
  '🤔 Mmm, vediamo...', '⚡ Reazione lenta!', '👑 Re della serata!',
];

const EMOJI_CHAT = ['😂', '🔥', '❤️', '👏', '😱', '🎉', '🏆', '💧', '🎲', '👑', '😜', '⚡'];

// Regali virtuali in chat: gratis, solo divertimento, nessun premio vero.
const REGALI_CHAT = [
  { emoji: '👑', nome: 'Corona' }, { emoji: '🏆', nome: 'Trofeo' },
  { emoji: '🔥', nome: 'Fiamma' }, { emoji: '💎', nome: 'Diamante' },
  { emoji: '🎁', nome: 'Regalo' }, { emoji: '❤️', nome: 'Cuore' },
  { emoji: '⭐', nome: 'Stella' }, { emoji: '🎉', nome: 'Festa' },
];

// Amico locale: lista salvata sul telefono, invito con codice/testo pronto.
// Amici veri tra telefoni diversi si collegano con account e server.
type Friend = { id: string; name: string; language: string; addedAt: number };
// Notifica locale: push vere sul telefono arrivano con server/account.
type AppNotification = {
  id: string; title: string; text: string; time: number; read: boolean;
  kind: 'sfida' | 'torneo' | 'invito' | 'info';
};

// Squadra (coppie 2 contro 2 o più grandi): punti squadra salvati,
// chi perde paga pegno insieme. Mai punti per bere.
type Team = {
  id: string; name: string; emoji: string; color: string;
  playerIds: string[]; points: number; wins: number;
};
// Obbligo creato da un giocatore: mescolato con quelli normali.
type CustomObbligo = {
  id: string; text: string; authorId: string; authorName: string; createdAt: number;
};
// --- 0.4.2 Mazzi personalizzabili a schede tematiche ---
// Categorie: Family/Serata + Verità/Quiz/Obblighi. Mazzi e carte
// salvati solo sul telefono. Carta o mazzo nascosti/spenti non
// entrano mai nei giochi. Filtro contenuti sempre attivo.
type CategoriaMazzo = 'family' | 'serata' | 'verita' | 'quiz' | 'obblighi';
type TipoCarta = 'obbligo' | 'verita' | 'quiz';
type MazzoPersonalizzato = {
  id: string; nome: string; emoji: string; categoria: CategoriaMazzo;
  attivo: boolean; nascosto: boolean; createdAt: number;
};
type CartaPersonalizzata = {
  id: string; mazzoId: string; categoria: CategoriaMazzo; tipo: TipoCarta;
  text: string; options: string[]; answer: number; nascosta: boolean;
  authorId: string; authorName: string; createdAt: number;
};
const CATEGORIE_MAZZI: { id: CategoriaMazzo; emoji: string; nome: string; tipo: TipoCarta }[] = [
  { id: 'family', emoji: '🧸', nome: 'Family', tipo: 'obbligo' },
  { id: 'serata', emoji: '🎉', nome: 'Serata', tipo: 'obbligo' },
  { id: 'verita', emoji: '🤫', nome: 'Verità', tipo: 'verita' },
  { id: 'quiz', emoji: '❓', nome: 'Quiz', tipo: 'quiz' },
  { id: 'obblighi', emoji: '😜', nome: 'Obblighi', tipo: 'obbligo' },
];
const MAZZI_DEFAULT: MazzoPersonalizzato[] = [
  { id: 'mazzo-family', nome: 'Family dolce', emoji: '🧸', categoria: 'family', attivo: true, nascosto: false, createdAt: 0 },
  { id: 'mazzo-serata', nome: 'Serata party', emoji: '🎉', categoria: 'serata', attivo: true, nascosto: false, createdAt: 0 },
  { id: 'mazzo-verita', nome: 'Verità vostre', emoji: '🤫', categoria: 'verita', attivo: true, nascosto: false, createdAt: 0 },
  { id: 'mazzo-quiz', nome: 'Quiz vostro', emoji: '❓', categoria: 'quiz', attivo: true, nascosto: false, createdAt: 0 },
  { id: 'mazzo-obblighi', nome: 'Obblighi vostri', emoji: '😜', categoria: 'obblighi', attivo: true, nascosto: false, createdAt: 0 },
];
function pulisciMazzi(v: any): MazzoPersonalizzato[] {
  if (!Array.isArray(v)) return MAZZI_DEFAULT;
  const out = v.filter((m: any) => m && typeof m.nome === 'string' && m.nome.trim()
    && CATEGORIE_MAZZI.some((c) => c.id === m.categoria))
    .map((m: any) => ({
      id: typeof m.id === 'string' && m.id ? m.id : `mazzo${Math.random().toString(36).slice(2, 8)}`,
      nome: m.nome.trim().slice(0, 40),
      emoji: typeof m.emoji === 'string' && m.emoji ? m.emoji.slice(0, 4)
        : CATEGORIE_MAZZI.find((c) => c.id === m.categoria)?.emoji || '🃏',
      categoria: m.categoria as CategoriaMazzo,
      attivo: m.attivo !== false, nascosto: m.nascosto === true,
      createdAt: typeof m.createdAt === 'number' ? m.createdAt : 0,
    })).slice(0, 30);
  return out.length ? out : MAZZI_DEFAULT;
}
function pulisciCarte(v: any, mazzi: MazzoPersonalizzato[]): CartaPersonalizzata[] {
  if (!Array.isArray(v)) return [];
  return v.filter((c: any) => c && typeof c.text === 'string' && c.text.trim().length >= 5
    && !testoObbligoVietato(c.text)
    && mazzi.some((m) => m.id === c.mazzoId))
    .map((c: any) => {
      const mazzo = mazzi.find((m) => m.id === c.mazzoId);
      const tipo: TipoCarta = ['obbligo', 'verita', 'quiz'].includes(c.tipo) ? c.tipo : 'obbligo';
      const options = Array.isArray(c.options)
        ? c.options.map((o: any) => String(o || '').trim().slice(0, 60)).filter(Boolean).slice(0, 3) : [];
      return {
        id: typeof c.id === 'string' && c.id ? c.id : `carta${Math.random().toString(36).slice(2, 8)}`,
        mazzoId: c.mazzoId,
        categoria: (CATEGORIE_MAZZI.some((x) => x.id === c.categoria)
          ? c.categoria : mazzo?.categoria || 'obblighi') as CategoriaMazzo,
        tipo, text: c.text.trim().slice(0, 160),
        options: tipo === 'quiz' ? options : [],
        answer: Math.min(2, Math.max(0, Math.floor(c.answer) || 0)),
        nascosta: c.nascosta === true,
        authorId: typeof c.authorId === 'string' ? c.authorId : '',
        authorName: typeof c.authorName === 'string' ? c.authorName.slice(0, 40) : 'Giocatore',
        createdAt: typeof c.createdAt === 'number' ? c.createdAt : 0,
      };
    })
    .filter((c) => c.tipo !== 'quiz' || c.options.length === 3)
    .slice(0, 300);
}
// Sfida giornaliera di un giocatore: ultimo giorno fatto, serie, totale.
type DailyRecord = { lastDay: string; streak: number; total: number; bestStreak?: number; history?: { giorno: string; evento: string }[] };

const MAX_GIOCATORI = 20;
const COLORI_SQUADRE: [string, string, string][] = [
  ['🔴', 'Rossi', '#E53935'], ['🔵', 'Blu', '#1E88E5'],
  ['🟢', 'Verdi', '#43A047'], ['🟡', 'Gialli', '#F9A825'],
];
// Missioni della sfida giornaliera: diverse ogni giorno, mai bere.
const MISSIONI_GIORNALIERE = [
  '🏆 Vinci una partita a qualsiasi gioco',
  '🎡 Fai un obbligo della ruota e completalo',
  '💧 Bevi 2 bicchieri grandi d’acqua durante la serata',
  '💬 Manda 3 messaggi gentili in chat di partita',
  '🎁 Manda un regalo virtuale a un amico in chat',
  '👥 Vinci un round in squadra col gruppo',
  '❓ Rispondi giusto a una domanda del Quiz',
  '⚡ Fai una Reazione veloce sotto i 400 ms',
  '😂 Fai ridere il gruppo con una battuta',
  '👥 Invita un amico in partita',
  '🎲 Lancia i dadi e fai un doppio',
  '🤫 Rispondi a una Verità o fai un Obbligo',
  '🏅 Gioca una sfida di torneo',
  '📸 Metti o cambia foto profilo o bio',
];
// --- Sfida del Giorno: evento rotante, cambia ogni giorno ---
type EventoGiorno = { emoji: string; nome: string; missione: string; giocoId: Screen; family: boolean };
const EVENTI_GIORNO: EventoGiorno[] = [
  { emoji: '🎡', nome: 'Giorno della Ruota', missione: 'Gira la ruota e completa un obbligo', giocoId: 'ruota', family: false },
  { emoji: '❓', nome: 'Giorno Quiz', missione: 'Rispondi giusto a 3 domande Quiz', giocoId: 'quiz', family: true },
  { emoji: '🤝', nome: 'Giorno Squadre', missione: 'Vinci un round in squadra col gruppo', giocoId: 'squadre', family: true },
  { emoji: '⚡', nome: 'Giorno Lampo', missione: 'Vinci un round di Reazione veloce', giocoId: 'reazione', family: true },
  { emoji: '🤫', nome: 'Giorno Verità', missione: 'Rispondi a una Verità o fai un Obbligo', giocoId: 'verita', family: false },
  { emoji: '🎲', nome: 'Giorno Dadi', missione: 'Fai un doppio con i dadi', giocoId: 'dadi', family: true },
  { emoji: '🏆', nome: 'Giorno Torneo', missione: 'Gioca una sfida di torneo', giocoId: 'torneo', family: true },
  { emoji: '👑', nome: 'Giorno Corona', missione: 'Ruota della vergogna: titolo comico, solo se vuoi', giocoId: 'vergogna', family: false },
  { emoji: '🧸', nome: 'Giorno Family', missione: 'Gioca una partita dolce in famiglia, zero alcol', giocoId: 'bambini', family: true },
  { emoji: '🎉', nome: 'Giorno Festa', missione: 'Gioca un round di Festa grande col gruppo', giocoId: 'festa', family: true },
  { emoji: '⚡', nome: 'Giorno Gruppo', missione: 'Vinci Reazione veloce davanti al gruppo', giocoId: 'reazione', family: true },
  { emoji: '🕵️', nome: 'Giorno Segreto', missione: 'Completa un obbligo segreto senza farti scoprire', giocoId: 'obbligo-segreto', family: false },
  { emoji: '💧', nome: 'Giorno Acqua', missione: 'Bevi 2 bicchieri grandi d’acqua e brinda', giocoId: 'quiz', family: true },
  { emoji: '😂', nome: 'Giorno Risate', missione: 'Fai ridere il gruppo con una battuta', giocoId: 'verita', family: true },
];
function eventoDelGiorno(giornoKey: string, family: boolean): EventoGiorno {
  const pool = family ? EVENTI_GIORNO.filter((e) => e.family) : EVENTI_GIORNO;
  const indice = Math.floor(new Date(giornoKey + 'T12:00:00').getTime() / 86400000);
  return pool[((indice % pool.length) + pool.length) % pool.length];
}
// Statistiche personali nel tempo, per giocatore e per giorno.
type StatGiorno = {
  roundVinti: number; roundGiocati: number; partite: number;
  partiteVinte: number; punti: number; obblighi: number; sfide: number;
};
const STAT_GIORNO_VUOTA: StatGiorno = {
  roundVinti: 0, roundGiocati: 0, partite: 0, partiteVinte: 0,
  punti: 0, obblighi: 0, sfide: 0,
};
type StatistichePersonali = Record<string, Record<string, StatGiorno>>;
function pulisciStatistiche(v: any): StatistichePersonali {
  if (!v || typeof v !== 'object') return {};
  const out: StatistichePersonali = {};
  Object.entries(v).slice(0, 30).forEach(([playerId, giorni]: [string, any]) => {
    if (!giorni || typeof giorni !== 'object') return;
    out[playerId] = {};
    Object.entries(giorni).slice(-90).forEach(([giorno, st]: [string, any]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(giorno) || !st || typeof st !== 'object') return;
      const n = (x: any) => Math.max(0, Math.floor(x) || 0);
      out[playerId][giorno] = {
        roundVinti: n(st.roundVinti), roundGiocati: n(st.roundGiocati),
        partite: n(st.partite), partiteVinte: n(st.partiteVinte),
        punti: n(st.punti), obblighi: n(st.obblighi), sfide: n(st.sfide),
      };
    });
  });
  return out;
}
// --- Filtro chat insulti e parole cattive (italiano + inglese) ---
// Livello 'normale': la parola cattiva viene coperta con le stelle
// (****) e il messaggio parte pulito, ma conta un avviso.
// Livello 'forte': il messaggio viene bloccato del tutto, avviso.
// Modalità bambini: filtro MASSIMO sempre (forte + parole leggere).
// Regola di Amine: avviso 1/3, 2/3, al 3/3 BAN dalla chat/stanza.
type LivelloFiltroChat = 'normale' | 'forte';
const PAROLE_CATTIVE = [
  // Italiano: insulti e parolacce forti
  'cazzo', 'merda', 'stronzo', 'stronza', 'stronzi', 'stronze',
  'puttana', 'puttane', 'troia', 'troie', 'fanculo', 'vaffanculo',
  'bastardo', 'bastarda', 'bastardi', 'coglione', 'coglioni',
  'minchia', 'porco dio', 'porcodio', 'dio cane', 'diocane',
  'fica', 'figa', 'pompino', 'inculare', 'frocio', 'ricchione',
  'negro', 'negra', 'terrone', 'terrona', 'mongolo', 'ritardato',
  'ritardata', 'handicappato', 'handicappata', 'zoccola', 'bagascia',
  'cornuto', 'cornuta', 'succhiami', 'leccaculo', 'rompicoglioni',
  'testa di cazzo', 'pezzo di merda', 'figlio di puttana',
  // English: strong insults and swear words
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit',
  'bitch', 'bastard', 'asshole', 'dickhead', 'pussy', 'whore',
  'slut', 'nigger', 'nigga', 'faggot', 'retard', 'retarded',
  'cunt', 'wanker', 'prick', 'douchebag', 'son of a bitch', 'ammazzati', 'ucciditi', 'suicidati', 'schifoso', 'schifosa', 'odio tutti',
];
// Parole leggere: prese solo col filtro forte / bambini (massimo).
const PAROLE_CATTIVE_LEGGERE = [
  'stupido', 'stupida', 'idiota', 'scemo', 'scema', 'cretino',
  'cretina', 'imbecille', 'deficiente', 'tonto', 'tonta', 'culo',
  'cacca', 'pipi', 'scemo', 'babbeo', 'grullo', 'pirla', 'mona',
  'stupid', 'idiot', 'dumb', 'loser', 'shut up', 'hate you',
  'ugly', 'sucks', 'damn', 'hell', 'crap', 'ass', 'jerk', 'moron',
];
// Per gli obblighi creati dai giocatori resta anche il blocco alcol:
// mai obblighi che parlano di bere, mai premi per bere.
const PAROLE_ALCOL = [
  'shot', 'alcol', 'vodka', 'whisky', 'whiskey', 'birra', 'vino',
  'ubriac', 'grappa', 'tequila', 'rum', 'gin tonic', 'spritz',
];
// Normalizza carattere per carattere (stessa lunghezza, così le
// stelle coprono il punto giusto): minuscole, niente accenti e
// trucchi tipo c@zzo, c4zzo, m3rda, $tronzo.
function normalizzaPerFiltro(testo: string): string {
  const mappa: Record<string, string> = {
    'à': 'a', 'á': 'a', 'â': 'a', 'ä': 'a', 'è': 'e', 'é': 'e',
    'ê': 'e', 'ë': 'e', 'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i',
    'ò': 'o', 'ó': 'o', 'ô': 'o', 'ö': 'o', 'ù': 'u', 'ú': 'u',
    'û': 'u', 'ü': 'u', 'ç': 'c', 'ñ': 'n',
    '@': 'a', '4': 'a', '3': 'e', '1': 'i', '0': 'o',
    '$': 's', '5': 's', '7': 't',
  };
  return testo.toLowerCase().split('').map((ch) => mappa[ch] || ch).join('');
}
// Cerca una parola anche scritta con separatori (c.a.z.z.o, c a z z o,
// c-a-z-z-o) ma non dentro un'altra parola (niente falsi allarmi).
function regexParolaCattiva(parola: string): RegExp {
  const lettere = parola.split('').map((ch) => (ch === ' ' ? '[^a-z]+' : ch));
  // Niente lookbehind (Hermes su Android può non supportarlo):
  // il carattere prima è un gruppo catturato, tolto dagli indici.
  return new RegExp(`(^|[^a-z])(${lettere.join('[^a-z]{0,2}')})(?![a-z])`, 'g');
}
function analizzaTestoChat(
  testo: string,
  livello: LivelloFiltroChat | 'massimo',
): { trovata: boolean; parola: string; censurato: string } {
  const parole = livello === 'normale'
    ? PAROLE_CATTIVE
    : [...PAROLE_CATTIVE, ...PAROLE_CATTIVE_LEGGERE];
  const normalizzato = normalizzaPerFiltro(testo);
  let censurato = testo;
  let primaParola = '';
  // Dalla più lunga alla più corta: "figlio di puttana" prima di "puttana".
  const ordinate = [...parole].sort((a, b) => b.length - a.length);
  for (const parola of ordinate) {
    const re = regexParolaCattiva(parola);
    let m: RegExpExecArray | null;
    const intervalli: [number, number][] = [];
    while ((m = re.exec(normalizzato)) !== null) {
      const da = m.index + m[1].length;
      intervalli.push([da, da + m[2].length]);
      if (!primaParola) primaParola = parola;
    }
    if (intervalli.length) {
      const caratteri = censurato.split('');
      intervalli.forEach(([da, a]) => {
        for (let i = da; i < a && i < caratteri.length; i++) {
          if (/[a-zA-ZÀ-ÿ0-9@$]/.test(caratteri[i])) caratteri[i] = '*';
        }
      });
      censurato = caratteri.join('');
    }
  }
  return { trovata: primaParola !== '', parola: primaParola, censurato };
}
// Obblighi creati dai giocatori: filtro rafforzato (forte, anche le
// parole leggere e i trucchi con separatori) + blocco parole alcol.
const FRASI_OBBLIGO_VIETATE = [
  'uccidi', 'suicid', 'droga', 'cocaina', 'eroina', 'sesso', 'nudo', 'nuda',
  'spogli', 'foto intima', 'indirizzo di casa', 'numero di telefono',
  'password', 'carta di credito', 'rubare', 'ruba ', 'picchia', 'minaccia',
  'dare fuoco', 'fai male', 'ferisci', 'bacia', 'tocca il corpo',
];
function testoObbligoVietato(testo: string): string {
  const esito = analizzaTestoChat(testo, 'forte');
  if (esito.trovata) return esito.parola;
  const pulito = normalizzaPerFiltro(testo).replace(/[^a-z ]+/g, ' ');
  const frase = FRASI_OBBLIGO_VIETATE.find((w) => pulito.includes(w));
  if (frase) return frase;
  return PAROLE_ALCOL.find((w) => regexParolaCattiva(w).test(pulito)) || '';
}
function chiaveGiorno(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Avatar profilo senza foto: emoji + colore a scelta.
const AVATAR_EMOJI = ['😀', '😎', '🤠', '🦁', '🐱', '🐶', '🦊', '🐼', '👑', '🔥', '⭐', '🎲'];
const AVATAR_COLORI = ['#8E24AA', '#E53935', '#FB8C00', '#43A047', '#039BE5', '#D81B60', '#00897B', '#5E35B1'];
const BIO_MAX = 80;
// Foto profilo piccola: oltre questa misura base64 non la salviamo,
// per non riempire la memoria del telefono.
const FOTO_MAX_CARATTERI = 350000;

// Profilo: paesi principali pronti + paese libero scritto a mano.
const PAESI_SUGGERITI = [
  '🇮🇹 Italia', '🇲🇦 Marocco', '🇫🇷 Francia', '🇩🇪 Germania', '🇪🇸 Spagna',
  '🇵🇹 Portogallo', '🇬🇧 Regno Unito', '🇷🇴 Romania', '🇦🇱 Albania',
  '🇺🇦 Ucraina', '🇷🇺 Russia', '🇨🇳 Cina', '🇹🇳 Tunisia', '🇩🇿 Algeria',
  '🇪🇬 Egitto', '🇧🇷 Brasile', '🇺🇸 Stati Uniti', '🇨🇭 Svizzera',
  '🇧🇪 Belgio', '🇳🇱 Paesi Bassi',
];
// Sesso facoltativo: si può anche non scegliere niente.
const SESSI: { id: Player['sex']; label: string }[] = [
  { id: '', label: 'Non scelto' },
  { id: 'uomo', label: '♂️ Uomo' },
  { id: 'donna', label: '♀️ Donna' },
  { id: 'altro', label: '🌈 Altro' },
  { id: 'non-dirlo', label: '🤫 Preferisco non dirlo' },
];
function etichettaSesso(sex: Player['sex']) {
  return SESSI.find((x) => x.id === sex)?.label || 'Non scelto';
}
// Data di nascita facoltativa e privata: valida solo se è una data
// vera, non futura e con età ragionevole. Ritorna YYYY-MM-DD o ''.
function pulisciDataNascita(valore: unknown): string {
  if (typeof valore !== 'string') return '';
  const m = valore.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const anno = Number(m[1]); const mese = Number(m[2]); const giorno = Number(m[3]);
  const d = new Date(anno, mese - 1, giorno);
  const oggi = new Date();
  if (d.getFullYear() !== anno || d.getMonth() !== mese - 1 || d.getDate() !== giorno) return '';
  if (anno < 1900 || d.getTime() > oggi.getTime()) return '';
  const eta = etaDaDataNascita(valore.trim());
  return eta !== null && eta <= 120 ? valore.trim() : '';
}
function etaDaDataNascita(birthDate: string): number | null {
  const m = (birthDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const anno = Number(m[1]); const mese = Number(m[2]); const giorno = Number(m[3]);
  const nascita = new Date(anno, mese - 1, giorno);
  if (nascita.getFullYear() !== anno || nascita.getMonth() !== mese - 1 || nascita.getDate() !== giorno) return null;
  const oggi = new Date();
  let eta = oggi.getFullYear() - anno;
  if (oggi.getMonth() < mese - 1 || (oggi.getMonth() === mese - 1 && oggi.getDate() < giorno)) eta -= 1;
  return eta >= 0 ? eta : null;
}
function formattaDataNascita(birthDate: string) {
  const m = (birthDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}
function minorenneConData(p: Player) {
  const eta = etaDaDataNascita(p.birthDate);
  return eta !== null && eta < 18;
}

// Lingue dell'app e delle partite online: chi gioca online cerca persone
// che parlano la sua lingua. Nome in italiano + nome nella lingua stessa.
type Lingua = { code: string; flag: string; nome: string; nativo: string; locale: string };
const LINGUE: Lingua[] = [
  { code: 'it', flag: '🇮🇹', nome: 'Italiano', nativo: 'Italiano', locale: 'it-IT' },
  { code: 'en', flag: '🇬🇧', nome: 'Inglese', nativo: 'English', locale: 'en-GB' },
  { code: 'fr', flag: '🇫🇷', nome: 'Francese', nativo: 'Français', locale: 'fr-FR' },
  { code: 'de', flag: '🇩🇪', nome: 'Tedesco', nativo: 'Deutsch', locale: 'de-DE' },
  { code: 'es', flag: '🇪🇸', nome: 'Spagnolo', nativo: 'Español', locale: 'es-ES' },
  { code: 'pt', flag: '🇵🇹', nome: 'Portoghese', nativo: 'Português', locale: 'pt-PT' },
  { code: 'ar', flag: '🇲🇦', nome: 'Arabo', nativo: 'العربية', locale: 'ar-MA' },
  { code: 'ro', flag: '🇷🇴', nome: 'Rumeno', nativo: 'Română', locale: 'ro-RO' },
  { code: 'sq', flag: '🇦🇱', nome: 'Albanese', nativo: 'Shqip', locale: 'sq-AL' },
  { code: 'uk', flag: '🇺🇦', nome: 'Ucraino', nativo: 'Українська', locale: 'uk-UA' },
  { code: 'ru', flag: '🇷🇺', nome: 'Russo', nativo: 'Русский', locale: 'ru-RU' },
  { code: 'zh', flag: '🇨🇳', nome: 'Cinese', nativo: '中文', locale: 'zh-CN' },
];

function linguaDi(code: string): Lingua {
  return LINGUE.find((l) => l.code === code) || LINGUE[0];
}

// Stanze di ANTEPRIMA per mostrare come sarà l'Online: non sono persone
// vere e non si può entrare finché non colleghiamo server e account.
const STANZE_ANTEPRIMA = [
  { id: 'a1', nome: 'Serata tra amici', gioco: '🎡 Ruota obblighi', lingua: 'it', giocatori: 3, max: 6, modalita: '💧 Senza alcol' },
  { id: 'a2', nome: 'Quiz del venerdì', gioco: '❓ Quiz', lingua: 'it', giocatori: 5, max: 8, modalita: '💧 Senza alcol' },
  { id: 'a3', nome: 'Party night', gioco: '🎲 Dadi', lingua: 'en', giocatori: 4, max: 6, modalita: '🍹 Con alcol 18+' },
  { id: 'a4', nome: 'Soirée rigolote', gioco: '🤫 Verità o Obbligo', lingua: 'fr', giocatori: 2, max: 6, modalita: '💧 Senza alcol' },
  { id: 'a5', nome: 'Noche de juegos', gioco: '🤝 Coppie e squadre', lingua: 'es', giocatori: 2, max: 4, modalita: '💧 Senza alcol' },
  { id: 'a6', nome: 'سهرة الأصدقاء', gioco: '🏆 Torneo', lingua: 'ar', giocatori: 6, max: 8, modalita: '💧 Senza alcol' },
  { id: 'a7', nome: 'Seară cu prietenii', gioco: '🎉 Festa grande', lingua: 'ro', giocatori: 2, max: 4, modalita: '💧 Senza alcol' },
  { id: 'a8', nome: 'Вечір з друзями', gioco: '❓ Quiz', lingua: 'uk', giocatori: 3, max: 6, modalita: '💧 Senza alcol' },
];

const OBBLIGHI = [
  'Canta il ritornello di una canzone a squarciagola',
  'Fai 10 flessioni davanti a tutti',
  'Balla per 30 secondi senza musica',
  'Parla in dialetto per 5 minuti',
  'Fai una foto buffa e mostrala al gruppo',
  'Imita un animale scelto dagli amici',
  'Di’ un complimento sincero a ogni giocatore',
  'Racconta una barzelletta: se nessuno ride, riprova',
  'Cammina come un modello per la stanza',
  'Fai finta di essere un telecronista per 1 minuto',
  'Disegna a occhi chiusi: gli amici devono indovinare',
  'Parla con la voce da robot fino al prossimo turno',
  'Fai 20 saltelli contando ad alta voce',
  'Imita il giocatore alla tua sinistra per 1 minuto',
  'Canta tutto quello che dici per 2 minuti',
  'Fai la faccia più buffa e tienila 10 secondi',
  'Racconta la tua giornata come un film d’azione',
  'Parla senza usare la lettera A per 1 minuto',
  'Fai finta di vendere una sedia come fosse d’oro',
  'Balla la macarena da solo, con impegno',
  'Imita un gatto che chiede da mangiare',
  'Di’ l’alfabeto al contrario, o almeno provaci',
  'Fai 5 squat dicendo “forza!” a ogni squat',
  'Presenta gli amici come una squadra di calcio',
  'Parla in rima per 3 frasi di fila',
  'Fai finta di essere un cameriere di lusso',
  'Mima un mestiere: gli amici indovinano',
  'Canta “tanti auguri” a qualcuno a caso',
  'Tieni un libro in equilibrio sulla testa per 30 secondi',
  'Fai il verso di 5 animali in 10 secondi',
  'Racconta una cosa imbarazzante ma leggera',
  'Cammina all’indietro per la stanza senza sbattere',
  'Imita una pubblicità famosa a modo tuo',
  'Parla come un nonno che racconta i suoi tempi',
  'Fai finta di guidare una moto invisibile',
  'Di’ 5 città in 5 secondi, senza sbagliare',
  'Balla solo con le spalle per 30 secondi',
  'Fai un discorso da presidente per 30 secondi',
  'Imita il rumore di una macchina che non parte',
  'Chiudi gli occhi e indovina chi ti tocca la spalla',
];

// Obblighi speciali Premium: si vedono nella prova di 3 giorni, veri con Google Play.
const OBBLIGHI_SPECIALI = [
  '⭐ Fai da presentatore TV: presenta il prossimo gioco come una finale mondiale',
  '⭐ Canta una canzone inventata sul giocatore alla tua destra',
  '⭐ Fai il discorso del campione con trofeo immaginario in mano',
  '⭐ Imita la voce comica dell’app per annunciare il prossimo pegno',
  '⭐ Balla come se fossi in un video musicale, con finale a sorpresa',
  '⭐ Racconta la serata come un telecronista sportivo in diretta',
];

// Dadi personalizzati e sfondi belli: il primo è gratis per tutti, gli
// altri si sbloccano per il campione settimanale (restano suoi su questo
// telefono) oppure mentre Premium è attivo (prova 3 giorni o mese vinto).
type StileDado = {
  id: string; nome: string; emoji: string;
  bg: string; bordo: string; faccia: string; gratis?: boolean;
  luce: string; ombra: string; accento: string;
  texture: 'liscia' | 'oro' | 'neon' | 'arcobaleno' | 'diamante' | 'fuoco' | 'oceano' | 'galassia';
};
const STILI_DADI: StileDado[] = [
  { id: 'classico', nome: 'Classico', emoji: '🎲', bg: '#FFFFFF', bordo: '#263238', faccia: '#263238', gratis: true, luce: '#FFFFFF', ombra: '#B0BEC5', accento: '#ECEFF1', texture: 'liscia' },
  { id: 'oro-campione', nome: 'Oro campione', emoji: '👑', bg: '#FFF8E1', bordo: '#FF8F00', faccia: '#E65100', luce: '#FFFDE7', ombra: '#FF8F00', accento: '#FFD54F', texture: 'oro' },
  { id: 'neon-party', nome: 'Neon party', emoji: '💜', bg: '#311B92', bordo: '#E040FB', faccia: '#FFEB3B', luce: '#7C4DFF', ombra: '#12005E', accento: '#E040FB', texture: 'neon' },
  { id: 'arcobaleno', nome: 'Arcobaleno', emoji: '🌈', bg: '#FFF3E0', bordo: '#8E24AA', faccia: '#4A148C', luce: '#FFFFFF', ombra: '#CE93D8', accento: '#FFCA28', texture: 'arcobaleno' },
  { id: 'diamante', nome: 'Diamante', emoji: '💎', bg: '#E1F5FE', bordo: '#039BE5', faccia: '#01579B', luce: '#FFFFFF', ombra: '#81D4FA', accento: '#B3E5FC', texture: 'diamante' },
  { id: 'fuoco', nome: 'Fuoco', emoji: '🔥', bg: '#3E2723', bordo: '#FF5722', faccia: '#FFCC02', luce: '#FF7043', ombra: '#1B0000', accento: '#FFCC02', texture: 'fuoco' },
  { id: 'oceano', nome: 'Oceano', emoji: '🌊', bg: '#E0F7FA', bordo: '#00838F', faccia: '#004D40', luce: '#FFFFFF', ombra: '#4DD0E1', accento: '#26A69A', texture: 'oceano' },
  { id: 'galassia', nome: 'Galassia', emoji: '🌌', bg: '#1A237E', bordo: '#7986CB', faccia: '#FFFFFF', luce: '#5C6BC0', ombra: '#05051F', accento: '#B39DDB', texture: 'galassia' },
];

type SfondoApp = {
  id: string; nome: string; emoji: string; decorazione: string;
  root: string; header: string; headerBordo: string; gratis?: boolean;
};
const SFONDI_APP: SfondoApp[] = [
  { id: 'crema', nome: 'Crema party', emoji: '🎉', decorazione: '🎲 🎡 🏆 🎉 🎲', root: '#EFE6FF', header: '#2A0A5E', headerBordo: '#4A148C', gratis: true },
  { id: 'tramonto', nome: 'Tramonto', emoji: '🌅', decorazione: '🌅 🧡 🌇 ✨ 🌅', root: '#FCE4EC', header: '#AD1457', headerBordo: '#880E4F' },
  { id: 'notte-neon', nome: 'Notte neon', emoji: '🌃', decorazione: '🌃 💜 💙 ✨ 🌃', root: '#E8EAF6', header: '#1A237E', headerBordo: '#E040FB' },
  { id: 'oceano', nome: 'Oceano', emoji: '🌊', decorazione: '🌊 🐠 💧 🏝️ 🌊', root: '#E0F7FA', header: '#006064', headerBordo: '#00838F' },
  { id: 'foresta', nome: 'Foresta', emoji: '🌿', decorazione: '🌿 🌳 🍀 🌼 🌿', root: '#E8F5E9', header: '#1B5E20', headerBordo: '#2E7D32' },
  { id: 'oro-campione', nome: 'Oro campione', emoji: '👑', decorazione: '👑 🏆 💎 🏆 👑', root: '#FFF8E1', header: '#E65100', headerBordo: '#FFC107' },
  { id: 'galassia', nome: 'Galassia', emoji: '🌌', decorazione: '🌌 ⭐ 🚀 ✨ 🌌', root: '#EDE7F6', header: '#311B92', headerBordo: '#7C4DFF' },
  { id: 'arcobaleno', nome: 'Arcobaleno party', emoji: '🌈', decorazione: '🌈 🎈 🎊 🎈 🌈', root: '#FFF3E0', header: '#D81B60', headerBordo: '#FB8C00' },
];

// Personalizza (Dadi/Sfondi): ogni carta ha un livello 1-5 salvato sul
// telefono. Migliora costa punti veri guadagnati in Lega + serata dal
// giocatore scelto; i punti spesi restano segnati, così il saldo è vero
// e non si può spendere due volte lo stesso punto. Mai punti per bere.
const LIVELLO_CARTA_MAX = 5;
const COSTI_MIGLIORA_CARTA = [100, 250, 500, 900]; // da liv.1->2 ... 4->5
const COLLEZIONI_CARTE = ['Party', 'Campione', 'Neon', 'Natura', 'Leggenda'];
function collezioneCarta(indice: number) {
  return COLLEZIONI_CARTE[indice % COLLEZIONI_CARTE.length];
}
function raritaCarta(indice: number, gratis?: boolean) {
  if (gratis) return 'Base';
  return ['Rara', 'Epica', 'Leggendaria', 'Rara', 'Epica', 'Leggendaria', 'Mitica'][indice % 7];
}

// Negozio 0.3.9: dorsi, tabelloni, dadi e sfondi nostri.
// Alcuni a monete vere guadagnate, speciali € in anteprima bloccata.
const NEGOZIO = [
 {id:'dorso-classico',cat:'🃏 Dorsi carte',nome:'Dorso festa',emoji:'🎡',monete:0,colore:'#8E24AA'},
 {id:'dorso-oro',cat:'🃏 Dorsi carte',nome:'Dorso oro',emoji:'👑',monete:300,colore:'#F9A825'},
 {id:'dorso-neon',cat:'🃏 Dorsi carte',nome:'Dorso neon',emoji:'🌃',euro:'1,99',colore:'#311B92'},
 {id:'tavolo-legno',cat:'🎲 Tabelloni',nome:'Tavolo caldo',emoji:'🪵',monete:0,colore:'#6D4C41'},
 {id:'tavolo-festa',cat:'🎲 Tabelloni',nome:'Tavolo festa',emoji:'🎉',monete:400,colore:'#D81B60'},
 {id:'tavolo-campione',cat:'🎲 Tabelloni',nome:'Tavolo campione',emoji:'🏆',euro:'2,99',colore:'#E65100'},
 {id:'dado-negozio',cat:'🎲 Dadi e sfondi',nome:'Dado arcobaleno',emoji:'🌈',monete:250,colore:'#00897B'},
 {id:'sfondo-negozio',cat:'🎲 Dadi e sfondi',nome:'Sfondo tramonto',emoji:'🌅',monete:250,colore:'#AD1457'},
 {id:'pack-vip',cat:'🎲 Dadi e sfondi',nome:'Pack VIP',emoji:'💎',euro:'4,99',colore:'#4A148C'},
] as const;

const VERITA = [
  'Qual è la cosa più buffa che ti è successa quest’anno?',
  'Che canzone canti sotto la doccia?',
  'Qual è il tuo cibo preferito in assoluto?',
  'Hai mai fatto finta di essere malato per saltare qualcosa?',
  'Qual è il viaggio più bello che hai fatto?',
  'Che superpotere vorresti avere?',
  'Qual è la tua più grande paura buffa?',
  'Chi è la persona che ti fa ridere di più?',
  'Qual è stato il tuo peggior taglio di capelli?',
  'Che cosa faresti con un milione di euro?',
  'Qual è il film che hai visto più volte?',
  'Hai mai perso una scommessa? Racconta!',
  'Qual è la cosa più strana che hai mangiato?',
  'Che lavoro sognavi da piccolo?',
  'Qual è il tuo talento nascosto?',
  'Di che cosa sei più orgoglioso?',
];

const BATTUTE = [
  'Chi perde paga, chi vince ride!',
  'La ruota gira, il pegno arriva!',
  'Niente scuse: il dado ha parlato!',
  'Campione d’acqua cercasi!',
  'Stasera qualcuno balla senza musica!',
  'Il pegno non dorme mai!',
  'Amici veri, pegni veri!',
  'Chi ha paura del pegno? Nessuno… forse!',
  'La fortuna è cieca, il pegno ci vede benissimo!',
  'Tre bicchieri d’acqua e via, campione!',
  'Il dado rotola, la dignità traballa!',
  'Vincere è bello, guardare gli altri pagare è meglio!',
  'Qui si ride, poi si paga pegno!',
  'La ruota ha già deciso, manca solo il nome!',
  'Nessun giocatore è stato risparmiato stasera!',
  'Il trofeo acqua brilla già da lontano!',
];

// --- 1) Voce comica che prende in giro col nome: mai offensiva ---
const FRASI_PERDE = [
  '{nome}, hai perso ancora! La ruota ti conosce già per nome!',
  '{nome}, il dado ha parlato e ha detto il tuo nome due volte!',
  'Attenzione attenzione: {nome} paga pegno! Tutti in piedi, si ride!',
  '{nome}, la fortuna oggi ha preso un giorno di ferie!',
  '{nome}, anche il pegno ti stava aspettando con la sedia pronta!',
  '{nome}, non è sfortuna: è talento naturale per perdere!',
];
const FRASI_PAGA = [
  '{nome}, paga pegno! Con stile, mi raccomando!',
  '{nome}, tocca a te: la scena è tua, campione del pegno!',
  '{nome}, niente scuse: il pegno è servito, caldo caldo!',
  '{nome}, respira, sorridi e paga pegno come un vero re!',
];
const FRASI_FATTO = [
  '{nome}, obbligo fatto! Che spettacolo, quasi professionale!',
  'Bravo {nome}! Pegno pagato e dignità quasi intatta!',
  '{nome}, ce l’hai fatta! Il pubblico chiede il bis, ma per pietà no!',
];
const FRASI_VINCE = [
  '{nome} vince! Gli altri possono solo applaudire e pagare pegno!',
  'Campione {nome}! La corona brilla e gli amici tremano!',
  '{nome} è in forma smagliante: vittoria pulita, pegno agli altri!',
  'Vince {nome}! Registratelo, perché potrebbe non ricapitare!',
];
// --- 0.4.3 Commenti dinamici del dado: fallback comico locale ---
// Usati subito e sempre disponibili; l'IA aggiunge una battuta
// nuova solo se collegata. Mai insulti, mai bere come premio.
type TipoCommentoDado = 'penalita' | 'sorpresa' | 'round-vinto' | 'round-perso'
  | 'striscia' | 'sfida-giorno' | 'riepilogo' | 'riscatto';
type FrequenzaCommenti = 'rara' | 'normale' | 'spesso';
const FRASI_COMMENTO_DADO: Record<TipoCommentoDado, string[]> = {
  penalita: [
    '{nome}, scena tua! Il pegno aspetta solo il tuo stile!',
    'Coraggio {nome}: fai ridere tutti e la corona buffa trema!',
    '{nome}, respira e sorridi: questo pegno diventerà leggenda!',
  ],
  sorpresa: [
    'Energia nuova in tavola! Il dado balla già da solo!',
    'Sorpresa riuscita: qui nessuno si annoia, parola di dado!',
    'Che colpo di scena! Anche la ruota sta applaudendo!',
  ],
  'round-vinto': [
    '{nome} vola! Gli altri guardano e prendono appunti!',
    'Round tuo, {nome}! Il dado fa l’inchino, quasi!',
    '{nome} è caldo caldo: attenti, potrebbe vincere ancora!',
  ],
  'round-perso': [
    '{nome}, niente paura: il prossimo round può cambiare tutto!',
    'Round andato, {nome}, ma la serata è ancora lunga!',
    '{nome}, sorridi: anche i campioni inciampano sul dado!',
  ],
  striscia: [
    '{nome} è in fiamme di bravura! Striscia da campione!',
    'Attenzione: {nome} non si ferma più, il dado è stupito!',
    '{nome}, che serie! La fortuna ti sta facendo l’occhiolino!',
  ],
  'sfida-giorno': [
    '{nome}, sfida del giorno domata! Il calendario applaude!',
    'Giorno vinto, {nome}! Domani il dado prepara un’altra sorpresa!',
    '{nome} segna un altro giorno da campione!',
  ],
  riepilogo: [
    'Che partita! Risate, pegni e un campione da incoronare!',
    'Fine spettacolo: il dado chiede già la rivincita!',
    'Serata da ricordare: tutti bravi, uno un po’ più fortunato!',
  ],
  riscatto: [
    '{nome}, riscatto lampo: velocità e sorriso, via!',
    'Ultima occasione buffa, {nome}: stupisci il dado!',
    '{nome}, sfida lampo accettata: il pubblico trattiene il fiato!',
  ],
};
// --- Dado parlante: reagisce a TUTTI i giocatori, col nome ---
// Richiami "Dai, sbrigati!" quando uno ci mette troppo a rispondere
// o a fare l'obbligo: divertenti, mai offensivi, sempre più buffi.
const FRASI_SBRIGATI: string[][] = [
  [
    'Dai {nome}, sbrigati! Il dado sta già sbadigliando!',
    'Ehi {nome}, tocca a te! Dai, dai, dai, senza paura!',
    '{nome}, il pubblico aspetta! Sbrigati, campione!',
  ],
  [
    'Dai {nome}, sbrigati davvero! Sono passati secoli, o quasi!',
    '{nome}, la ruota si sta addormentando… svegliala tu, sbrigati!',
    'Toc toc {nome}! C’è qualcuno in casa? Dai, sbrigati!',
  ],
  [
    '{nome}, ultimo richiamo del dado: sbrigati, o ti nomino campione mondiale di lentezza!',
    'Dai {nome}! Anche la corona buffa sta perdendo la pazienza… scherzo, ma sbrigati!',
    '{nome}, il dado ha contato fino a cento due volte! Sbrigati, per favore!',
  ],
];
// Con chi non collabora (lento, rifiuta, fa finta di niente) il
// dado diventa un pochino aggressivo/grintoso, ma SEMPRE comico:
// mai insulti, mai offese vere, mai umiliare nessuno.
const FRASI_DADO_GRINTOSO = [
  'Ehi {nome}! Basta fare finta di niente: il pegno non si fa da solo, forza!',
  '{nome}, sveglia! Qui si gioca, non si dorme in piedi. Dai, muoviti!',
  'Oh {nome}! Il dado sta perdendo la pazienza… e pure la dignità. Collaborare, prego!',
  '{nome}, non fare il furbo: tutti ti stanno guardando, e il pegno pure!',
  'Forza {nome}! Meno scuse, più spettacolo: il pubblico vuole il pegno!',
  '{nome}, ultimo avviso comico: o collabori, o ti nomino campione mondiale di finta niente!',
  'Dai {nome}, grinta! Sei un giocatore o una statua col nome?',
  '{nome}, il dado alza la voce ma col sorriso: adesso tocca a te, punto!',
];
const FRASI_CHAT_DADO = [
  '{nome} ha scritto in chat! Il dado legge tutto, eh!',
  'Messaggio di {nome}! Interessante, interessante…',
  '{nome} parla, il dado ascolta e annuisce!',
];
const FRASI_REGALO_DADO = [
  '{nome} ha mandato un regalo! Che generosità, il dado piange di gioia!',
  'Regalo da {nome}! Applausi, applausi!',
  '{nome} regala e il dado si commuove: che cuore grande!',
];
const FRASI_EMOJI_DADO = [
  '{nome} manda un’emoji gigante! Il dado la schiva ridendo!',
  'Emoji da {nome}! Volano emoji e volano risate!',
];
// --- Dado che ascolta la conversazione (SOLO col consenso) ---
// Commenta OGNI TANTO, con molta calma, senza disturbare: al
// massimo un commento comico ogni ~50 secondi e solo se sente
// qualcosa di buffo (risate, pegno, vittoria, un nome...).
// Ogni tanto tira fuori il nome di un giocatore per prenderlo in
// giro in modo divertente, mai offensivo. Nessuna registrazione
// salvata: le parole restano solo nel momento, mai in memoria.
const FRASI_ASCOLTO_RISATE = [
  'Ah, sento ridere! Qui qualcuno sta già pagando pegno col sorriso!',
  'Risate in arrivo… il dado annuisce piano piano, con calma.',
  'Che bella risata! La ruota si sta già scaldando, eh!',
];
const FRASI_ASCOLTO_PEGNO = [
  'Ho sentito la parola pegno… qualcuno trema già!',
  'Pegno, pegno… il dado finge di non sentire, ma ha sentito tutto!',
  'Si parla di obblighi? Io mi siedo comodo e guardo.',
];
const FRASI_ASCOLTO_VITTORIA = [
  'Qualcuno si sente già campione… calma, la ruota decide lei!',
  'Parole da vincitore! Vediamo se il dado è d’accordo…',
];
const FRASI_ASCOLTO_CALME = [
  'Io ascolto tranquillo tranquillo… voi giocate, io commento ogni tanto.',
  'Conversazione interessante! Il dado prende appunti immaginari.',
  'Con calma, ragazzi: la serata è lunga e i pegni sono tanti!',
  'Sento chiacchiere da veri campioni… o da futuri pagatori di pegno!',
];
const FRASI_ASCOLTO_NOME = [
  '{nome}, ho sentito il tuo nome… sei già famoso, o già nei guai col pegno!',
  'Ehi {nome}, parlano di te! Il dado ti guarda e sorride…',
  '{nome}, il tuo nome è uscito: la ruota ha drizzato le orecchie!',
];
const FRASI_PRESA_IN_GIRO_NOME = [
  '{nome}, ti vedo eh! Stai facendo la faccia da innocente, ma il pegno ti conosce!',
  'Attenzione {nome}: oggi hai l’aria di uno che pagherà pegno ridendo!',
  '{nome}, campione… di lentezza elegante! Scherzo, sei fortissimo!',
  'Ehi {nome}, se la fortuna fosse una persona, ti starebbe facendo l’occhiolino… o forse no!',
  '{nome}, il dado ti ha scelto per una carezza verbale: sei il più simpatico dei sospettati!',
  'Signori, un applauso per {nome}: futuro campione o futuro re del pegno, lo scopriremo!',
];
function fraseComica(modelli: string[], nome: string) {
  return caso(modelli).replace(/\{nome\}/g, nome || 'Campione');
}

// --- 2) Città contro città: città pronte + libera ---
const CITTA_SUGGERITE = [
  'Pavia', 'Milano', 'Roma', 'Napoli', 'Torino', 'Bologna', 'Firenze',
  'Venezia', 'Genova', 'Bari', 'Palermo', 'Catania', 'Verona', 'Padova',
];

// --- 4) Ruota della vergogna: corone buffe e titoli ---
const CORONE_BUFFI = ['👑', '🎩', '🤡', '🦄', '🍌', '🎪', '🫅', '🥳'];
const TITOLI_VERGOGNA = [
  'Re del pegno della serata', 'Campione ufficiale della sfortuna',
  'Sua Maestà del dado storto', 'Leggenda della ruota degli obblighi',
  'Sindaco della città dei perdenti', 'Professore emerito di pegni',
];

// --- 5) Serata a tema automatica ---
type SerataAuto = {
  id: string; nome: string; emoji: string; temaId: string;
  giochi: { id: Screen; emoji: string; nome: string }[];
  musica: string; ritmo: string; descrizione: string;
};
const SERATE_AUTO: SerataAuto[] = [
  {
    id: 'capodanno', nome: 'Serata Capodanno', emoji: '🎆', temaId: 'capodanno',
    giochi: [
      { id: 'ruota', emoji: '🎡', nome: 'Ruota obblighi' },
      { id: 'quiz', emoji: '❓', nome: 'Quiz Capodanno' },
      { id: 'festa', emoji: '🎉', nome: 'Festa grande' },
    ],
    musica: '🎆 Musica da festa di fine anno: conto alla rovescia e coriandoli',
    ritmo: 'tum tum pa, tum tum pa, tre due uno, festa!',
    descrizione: 'Botti, buoni propositi e pegni di mezzanotte.',
  },
  {
    id: 'estate', nome: 'Serata Estate', emoji: '🏖️', temaId: 'estate',
    giochi: [
      { id: 'reazione', emoji: '⚡', nome: 'Reazione veloce' },
      { id: 'festa', emoji: '🎉', nome: 'Festa grande' },
      { id: 'dadi', emoji: '🎲', nome: 'Dadi' },
    ],
    musica: '🏖️ Ritmo da spiaggia: onde, gelato e risate',
    ritmo: 'onda onda splash, onda onda splash, gelato per tutti!',
    descrizione: 'Spiaggia, sole e obblighi rinfrescanti.',
  },
  {
    id: 'halloween', nome: 'Serata Halloween', emoji: '🎃', temaId: 'halloween',
    giochi: [
      { id: 'verita', emoji: '🤫', nome: 'Verità o Obbligo' },
      { id: 'quiz', emoji: '❓', nome: 'Quiz Halloween' },
      { id: 'obbligo-segreto', emoji: '🕵️', nome: 'Obbligo segreto' },
    ],
    musica: '🎃 Musica paurosa ma buffa: fantasmi che ballano',
    ritmo: 'bu bu bu, dolcetto o scherzetto, bu bu bu!',
    descrizione: 'Zucche, fantasmi e pegni da brivido leggero.',
  },
  {
    id: 'neon', nome: 'Serata Neon Party', emoji: '🌃', temaId: 'classico',
    giochi: [
      { id: 'reazione', emoji: '⚡', nome: 'Reazione veloce' },
      { id: 'torneo', emoji: '🏆', nome: 'Torneo' },
      { id: 'vergogna', emoji: '👑', nome: 'Ruota della vergogna' },
    ],
    musica: '🌃 Ritmo neon da discoteca anni party',
    ritmo: 'boom boom clap, boom boom clap, mani in alto!',
    descrizione: 'Luci neon, sfide rapide e corona buffa.',
  },
  {
    id: 'cinema', nome: 'Serata Cinema', emoji: '🎬', temaId: 'classico',
    giochi: [
      { id: 'verita', emoji: '🤫', nome: 'Verità o Obbligo' },
      { id: 'squadre', emoji: '🤝', nome: 'Coppie e squadre' },
      { id: 'quiz', emoji: '❓', nome: 'Quiz' },
    ],
    musica: '🎬 Colonna sonora da film: presentazioni da star',
    ritmo: 'ta ta taaaan, scena uno, pegno in arrivo!',
    descrizione: 'Presentatevi come star e recitate i pegni.',
  },
  {
    id: 'sport', nome: 'Serata Derby', emoji: '⚽', temaId: 'classico',
    giochi: [
      { id: 'squadre', emoji: '👥', nome: 'Coppie e squadre' },
      { id: 'citta', emoji: '🏙️', nome: 'Città contro città' },
      { id: 'torneo', emoji: '🏆', nome: 'Torneo' },
    ],
    musica: '⚽ Telecronaca sportiva: cori da stadio in salotto',
    ritmo: 'ole ole ole, chi perde paga pegno, ole!',
    descrizione: 'Squadre, città rivali e telecronaca comica.',
  },
];


// --- 1) Mascotte dell'app: personaggio buffo, nome a scelta ---
type Mascotte = { id: string; nome: string; emoji: string; carattere: string; colore: string };
const MASCOTTE: Mascotte[] = [
  { id: 'pegnino', nome: 'Pegnino', emoji: '🎲', carattere: 'Il dado buffo che ride a ogni pegno', colore: '#8E24AA' },
  { id: 'ruotina', nome: 'Ruotina', emoji: '🎡', carattere: 'La ruota pazza che gira e commenta tutto', colore: '#D81B60' },
  { id: 're-pegno', nome: 'Re Pegno', emoji: '👑', carattere: 'Il re comico della serata, corona sempre storta', colore: '#FF8F00' },
  { id: 'buffo', nome: 'Buffo', emoji: '🦊', carattere: 'La volpe furba che prende in giro con affetto', colore: '#E65100' },
  { id: 'dadina', nome: 'Dadina', emoji: '😜', carattere: 'La faccia buffa che non smette mai di ridere', colore: '#00897B' },
];
const FRASI_MASCOTTE = [
  'Io sono la mascotte ufficiale: chi perde, paga pegno e io rido!',
  'La ruota mi ha detto un segreto: stasera qualcuno balla senza musica!',
  'Dado pronto, corona pronta, dignità… quasi pronta!',
  'Se ridete voi, rido anch’io. Se pagate pegno, rido il doppio!',
  'Nessuno scappa dal pegno: io controllo tutto dal tavolo!',
  'Campione d’acqua, ti sto guardando: sei il mio eroe!',
];
const RISATE_MASCOTTE = [
  'Ah ah ah! Questa è da filmare, solo se volete voi!',
  'Ah ah! Il pegno colpisce ancora!',
  'Ah ah ah! Nemmeno il dado ci credeva!',
  'Ah ah! Scusate, rido perché è troppo bello!',
];

// --- Tutorial breve: 5 passi, circa 30 secondi, saltabile ---
const PASSI_TUTORIAL = [
  { emoji: '🎲', titolo: 'Benvenuto in Paga Pegno!', testo: 'Chi perde paga pegno: obbligo deciso dall’app.' },
  { emoji: '👥', titolo: '1. Aggiungi i giocatori', testo: 'In Serata: nomi, beve/non beve, allergie.' },
  { emoji: '🎮', titolo: '2. Scegli il gioco', testo: 'Tocca Gioca, o scegli in Giochi. ⭐ = preferiti.' },
  { emoji: '🎡', titolo: '3. Chi perde paga pegno', testo: 'Chi non può bere lo shot sceglie: obbligo o 3 bicchieri d’acqua.' },
  { emoji: '🏆', titolo: '4. Trofei e classifiche', testo: 'Trofeo acqua, Lega e premi. Ora: Gioca!' },
];

// --- 2) Verità o Obbligo estrema: livelli sicuri, mai pericolosi ---
type LivelloEstremo = {
  id: string; nome: string; emoji: string; punti: number;
  descrizione: string; verita: string[]; obblighi: string[];
};
const LIVELLI_ESTREMI: LivelloEstremo[] = [
  {
    id: 'leggero', nome: 'Leggero', emoji: '😊', punti: 5,
    descrizione: 'Tranquillo e divertente, per scaldarsi.',
    verita: [
      'Qual è la cosa più buffa che hai fatto da piccolo?',
      'Che canzone ti vergogni un po’ di amare?',
      'Qual è il tuo piatto preferito della domenica?',
      'Hai mai riso nel momento sbagliato? Racconta!',
      'Qual è il tuo soprannome più buffo?',
      'Che cosa ti fa ridere sempre, anche da stanco?',
    ],
    obblighi: [
      'Fai un complimento teatrale a ogni giocatore',
      'Balla 20 secondi come se nessuno guardasse',
      'Imita il tuo animale preferito per 30 secondi',
      'Parla con la voce da presentatore per 1 minuto',
      'Fai la faccia più buffa e tienila 10 secondi',
      'Canta il ritornello che conosci meglio',
    ],
  },
  {
    id: 'folle', nome: 'Folle', emoji: '🤪', punti: 10,
    descrizione: 'Più pazzo e teatrale, ma sempre sicuro.',
    verita: [
      'Qual è la figuraccia più grande che hai fatto in pubblico?',
      'Hai mai mandato un messaggio alla persona sbagliata? Che è successo?',
      'Qual è la cosa più strana che hai nel telefono?',
      'Che bugia piccola hai detto per non uscire di casa?',
      'Qual è il tuo talento più inutile ma spettacolare?',
      'Hai mai ballato da solo davanti allo specchio? Con che canzone?',
    ],
    obblighi: [
      'Recita una scena drammatica per una scarpa persa',
      'Fai da telecronista mentre un amico beve un bicchiere d’acqua',
      'Cammina in passerella con un cappello immaginario enorme',
      'Imita tre giocatori di fila: gli altri indovinano chi sono',
      'Parla in rima per 5 frasi senza fermarti',
      'Fai un discorso da sindaco per salvare le patatine della serata',
    ],
  },
  {
    id: 'follissimo', nome: 'Follissimo', emoji: '🚀', punti: 15,
    descrizione: 'Il massimo della follia buffa: teatro puro, zero pericoli.',
    verita: [
      'Se la tua vita fosse un film comico, che titolo avrebbe e perché?',
      'Qual è la cosa più assurda che hai mai sognato? Raccontala tutta!',
      'Che cosa faresti per un giorno se fossi sindaco della tua città?',
      'Qual è la tua paura più ridicola, quella che fa ridere tutti?',
      'Hai mai parlato con un oggetto come se fosse una persona? Quale?',
      'Se potessi scambiare vita con un giocatore per un giorno, chi e perché?',
    ],
    obblighi: [
      'Metti in scena un musical di 1 minuto sulla serata, cantando tutto',
      'Fai da presentatore di un telegiornale assurdo con le notizie del tavolo',
      'Recita Romeo e Giulietta con una forchetta come protagonista',
      'Imita un alieno che scopre la pizza per la prima volta',
      'Fai un balletto completo con inchino finale e applausi immaginari',
      'Racconta la serata come un film d’azione, con effetti sonori a bocca',
    ],
  },
];

// --- 3) Classifica famiglie: nomi pronti + famiglia libera ---
const FAMIGLIE_SUGGERITE = [
  '🏠 La nostra famiglia', '👑 Famiglia Campioni', '😂 Famiglia Risate',
  '👵 Nonni e nipoti', '🎉 Cugini scatenati', '🍝 Famiglia Domenica',
  '⭐ Famiglia Stelle', '🔥 Famiglia Fiamme',
];

// --- 4) Obbligo del giorno mondiale: stesso per tutti, dalla data ---
const OBBLIGHI_MONDO = [
  '🌍 Fai un complimento a una persona che incontri oggi',
  '🌍 Balla 30 secondi sulla tua canzone preferita',
  '🌍 Di’ grazie a tre persone diverse, guardandole negli occhi',
  '🌍 Fai 10 saltelli e urla “buona giornata mondo!”',
  '🌍 Disegna un sole sorridente e mostralo a qualcuno',
  '🌍 Canta un ritornello a squarciagola, dove puoi',
  '🌍 Fai la faccia più buffa e falla ridere a qualcuno',
  '🌍 Bevi un bicchiere grande d’acqua e brinda alla salute',
  '🌍 Racconta una barzelletta a un amico o a un familiare',
  '🌍 Cammina 5 minuti all’aria aperta, senza telefono in mano',
  '🌍 Scrivi un messaggio gentile a una persona che non senti da tempo',
  '🌍 Imita il tuo animale preferito per 30 secondi',
  '🌍 Fai un applauso a te stesso per una cosa fatta bene',
  '🌍 Di’ “buongiorno” in tre lingue diverse',
  '🌍 Fai finta di essere un presentatore e presenta la tua giornata',
  '🌍 Sorridi a cinque persone oggi, anche solo con gli occhi',
  '🌍 Fai 5 squat dicendo “forza mondo!” a ogni squat',
  '🌍 Metti in ordine un piccolo angolo e festeggia come un campione',
  '🌍 Ascolta una canzone intera ballando da seduto',
  '🌍 Racconta un ricordo bello a qualcuno, in un minuto',
  '🌍 Fai un inchino teatrale a chi ti sta vicino',
  '🌍 Inventa un saluto segreto e insegnarlo a un amico',
  '🌍 Guarda il cielo per un minuto e di’ cosa vedi',
  '🌍 Fai una foto buffa solo se vuoi, e tienila per ridere domani',
];
function obbligoMondoDelGiorno(ms: number) {
  const d = new Date(ms);
  const chiave = d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  // Stessa data = stesso obbligo per tutti, su ogni telefono con l'app.
  return OBBLIGHI_MONDO[chiave % OBBLIGHI_MONDO.length];
}

// --- 1) Modalità coppia: romantica, divertente, dolce e sicura ---
const VERITA_COPPIA = [
  '💕 Qual è il ricordo più bello che abbiamo insieme?',
  '💕 Che cosa ti fa sorridere di me anche nelle giornate storte?',
  '💕 Se potessimo partire domani, dove andremmo e perché?',
  '💕 Qual è la prima cosa che hai pensato quando mi hai visto?',
  '💕 Che canzone ti fa pensare a noi due?',
  '💕 Qual è il complimento che vorresti sentire più spesso?',
  '💕 Che piccolo gesto ti rende felice ogni giorno?',
  '💕 Se fossimo un film, che titolo avrebbe la nostra storia?',
];
const OBBLIGHI_COPPIA = [
  '💕 Fatevi un complimento guardandovi negli occhi, senza ridere (o provateci)',
  '💕 Ballate insieme 30 secondi, anche senza musica',
  '💕 Uno fa da cameriere di lusso e serve un bicchiere d’acqua all’altro',
  '💕 Disegnate insieme un cuore e firmatevi dentro',
  '💕 Raccontate a turno il vostro ricordo preferito insieme, in 30 secondi',
  '💕 Fate una foto buffa insieme, solo se volete entrambi',
  '💕 Uno canta una strofa all’altro come una serenata teatrale',
  '💕 Scrivetevi un bigliettino dolce e scambiatevelo',
  '💕 Fate finta di conoscervi di nuovo: presentatevi come la prima volta',
  '💕 Scegliete insieme la canzone della vostra serata e cantatene il ritornello',
];

// --- 2) Ruota premi giornaliera: punti Lega o sblocco temporaneo ---
type PremioRuota = {
  id: string; emoji: string; nome: string;
  tipo: 'punti' | 'dado' | 'sfondo'; punti?: number; stileId?: string;
};
const PREMI_RUOTA: PremioRuota[] = [
  { id: 'punti-10', emoji: '⭐', nome: '+10 punti Lega', tipo: 'punti', punti: 10 },
  { id: 'dado-oro', emoji: '👑', nome: 'Dado Oro campione per 24 ore', tipo: 'dado', stileId: 'oro-campione' },
  { id: 'punti-25', emoji: '🏆', nome: '+25 punti Lega', tipo: 'punti', punti: 25 },
  { id: 'sfondo-tramonto', emoji: '🌅', nome: 'Sfondo Tramonto per 24 ore', tipo: 'sfondo', stileId: 'tramonto' },
  { id: 'punti-15', emoji: '🎲', nome: '+15 punti Lega', tipo: 'punti', punti: 15 },
  { id: 'dado-neon', emoji: '💜', nome: 'Dado Neon party per 24 ore', tipo: 'dado', stileId: 'neon-party' },
  { id: 'sfondo-galassia', emoji: '🌌', nome: 'Sfondo Galassia per 24 ore', tipo: 'sfondo', stileId: 'galassia' },
  { id: 'punti-50', emoji: '💎', nome: 'Premio grande: +50 punti Lega', tipo: 'punti', punti: 50 },
];
type WheelRewardState = {
  lastDay: string; prizeId: string; prizeName: string; playerName: string;
  tempDiceId: string; tempDiceUntil: number;
  tempBgId: string; tempBgUntil: number; spins: number;
};
const RUOTA_PREMI_VUOTA: WheelRewardState = {
  lastDay: '', prizeId: '', prizeName: '', playerName: '',
  tempDiceId: '', tempDiceUntil: 0, tempBgId: '', tempBgUntil: 0, spins: 0,
};

// --- 3) Sfida 1 contro 1: sfide rapide, stessa lingua online ---
const SFIDE_1VS1 = [
  '🕵️ Obbligo segreto: chi lo scopre per primo vince il round',
  '⚡ Reazione veloce: chi tocca prima quando diventa verde vince',
  '🎲 Dadi: un lancio a testa, numero più alto vince',
  '🤫 Verità lampo: risposta più divertente, votata dal gruppo, vince',
  '🤝 Squadre: il gruppo vota la coppia più affiatata',
  '❓ Quiz lampo: 3 domande, chi ne indovina di più vince',
  '😂 Battuta sfida: chi fa ridere di più gli altri vince',
  '🎡 Ruota: chi pesca l’obbligo più buffo e lo fa meglio vince',
];

// --- 4) Compleanno speciale: obblighi dolci per gli altri ---
const OBBLIGHI_COMPLEANNO = [
  '🎂 Canta “tanti auguri” a {nome} come un cantante famoso',
  '🎉 Fai un discorso di compleanno per {nome}, teatrale e dolce',
  '🎈 Balla 30 secondi in onore di {nome}',
  '👑 Presenta {nome} come re o regina della festa',
  '📸 Fai la faccia più buffa insieme a {nome}, solo se vuole',
  '🎁 Di’ tre cose belle su {nome}, guardandolo/a negli occhi',
  '🍰 Fai finta di portare una torta gigante a {nome}, con inchino',
  '🎤 Dedica una canzone a {nome} e cantane il ritornello',
  '🥳 Fai 10 saltelli urlando “auguri {nome}!”',
  '💌 Scrivi un bigliettino di auguri per {nome} e leggilo ad alta voce',
];

// --- 5) Bambini e famiglia: zero alcol, obblighi e quiz dolci ---
const OBBLIGHI_BAMBINI = [
  '🦁 Imita un leone gentile che saluta tutti',
  '🌈 Disegna un arcobaleno e mostralo alla famiglia',
  '🐰 Fai 5 saltelli come un coniglietto',
  '🎵 Canta una canzoncina che conosci',
  '🤗 Fai un complimento dolce a ogni giocatore',
  '🐶 Imita un cagnolino felice per 15 secondi',
  '⭐ Di’ 3 cose belle della tua giornata',
  '🕺 Balla 20 secondi come preferisci',
  '🦋 Muoviti come una farfalla per la stanza',
  '📚 Racconta una mini storia con un animale protagonista',
  '😀 Fai la faccia più buffa e fai ridere tutti',
  '💧 Bevi un bicchiere d’acqua e brinda alla famiglia',
];
const VERITA_BAMBINI = [
  '🌈 Qual è il tuo colore preferito e perché?',
  '🐶 Che animale vorresti come amico?',
  '🍦 Qual è il gelato più buono del mondo secondo te?',
  '⭐ Che cosa ti rende felice ogni giorno?',
  '🚀 Se potessi volare, dove andresti?',
  '🎈 Qual è la festa più bella che ricordi?',
];
const QUIZ_BAMBINI: { q: string; options: string[]; answer: number }[] = [
  { q: '🐶 Che verso fa il cane?', options: ['Miao', 'Bau', 'Muu'], answer: 1 },
  { q: '🌈 Quanti colori ha l’arcobaleno?', options: ['3', '7', '10'], answer: 1 },
  { q: '🍎 Di che colore è spesso una mela?', options: ['Rosso', 'Blu', 'Viola'], answer: 0 },
  { q: '☀️ Quando splende il sole?', options: ['Di notte', 'Di giorno', 'Mai'], answer: 1 },
  { q: '🐱 Quante zampe ha un gatto?', options: ['2', '4', '6'], answer: 1 },
  { q: '🎂 Cosa si soffia sulla torta di compleanno?', options: ['Candeline', 'Palloncini', 'Stelle'], answer: 0 },
];

const QUIZ: { q: string; options: string[]; answer: number }[] = [
  { q: 'Quanti minuti ci sono in 2 ore?', options: ['60', '120', '200'], answer: 1 },
  { q: 'Qual è la capitale d’Italia?', options: ['Milano', 'Napoli', 'Roma'], answer: 2 },
  { q: 'Quante zampe ha un ragno?', options: ['6', '8', '10'], answer: 1 },
  { q: 'Che colore nasce da blu + giallo?', options: ['Verde', 'Viola', 'Arancione'], answer: 0 },
  { q: 'Quanti giorni ha un anno bisestile?', options: ['364', '365', '366'], answer: 2 },
  { q: 'Qual è il pianeta più vicino al Sole?', options: ['Venere', 'Mercurio', 'Marte'], answer: 1 },
  { q: 'Quanti giocatori in campo per squadra nel calcio?', options: ['9', '10', '11'], answer: 2 },
  { q: 'Che animale è il migliore amico dell’uomo?', options: ['Gatto', 'Cane', 'Cavallo'], answer: 1 },
  { q: 'Quante facce ha un dado classico?', options: ['4', '6', '8'], answer: 1 },
  { q: 'In che città si trova la Torre Eiffel?', options: ['Londra', 'Parigi', 'Madrid'], answer: 1 },
  { q: 'Quanto fa 7 x 8?', options: ['54', '56', '64'], answer: 1 },
  { q: 'Qual è l’oceano più grande?', options: ['Atlantico', 'Indiano', 'Pacifico'], answer: 2 },
  { q: 'Quante corde ha una chitarra classica?', options: ['4', '5', '6'], answer: 2 },
  { q: 'Che frutto è simbolo di New York?', options: ['Pera', 'Mela', 'Banana'], answer: 1 },
  { q: 'Quanti continenti ci sono sulla Terra?', options: ['5', '6', '7'], answer: 2 },
  { q: 'Qual è il metallo liquido a temperatura ambiente?', options: ['Mercurio', 'Ferro', 'Rame'], answer: 0 },
];

// Pacchetti a tema selezionabili: obblighi e quiz Capodanno/estate/Halloween.
type TemaPack = {
  id: string; nome: string; emoji: string; descrizione: string;
  obblighi: string[]; quiz: { q: string; options: string[]; answer: number }[];
};
const TEMI: TemaPack[] = [
  {
    id: 'classico', nome: 'Classico', emoji: '🎲',
    descrizione: 'Obblighi e quiz normali di sempre.',
    obblighi: [], quiz: [],
  },
  {
    id: 'capodanno', nome: 'Capodanno', emoji: '🎆',
    descrizione: 'Botti, brindisi e buoni propositi: obblighi e quiz di fine anno.',
    obblighi: [
      '🎆 Fai il conto alla rovescia da 10 a 0 come a mezzanotte, con urlo finale',
      '🥂 Brinda con un bicchiere d’acqua facendo un discorso di Capodanno',
      '🎇 Imita un fuoco d’artificio con voce e braccia per 15 secondi',
      '📝 Di’ 3 buoni propositi buffi per l’anno nuovo',
      '🕛 Fai finta che manchino 10 secondi a mezzanotte e corri ad abbracciare tutti',
      '🍇 Mima di mangiare 12 chicchi d’uva velocissimo',
      '🎉 Lancia coriandoli immaginari e balla 30 secondi',
      '📺 Presenta il Capodanno in TV come un famoso conduttore',
    ],
    quiz: [
      { q: '🎆 A che ora si brinda a Capodanno?', options: ['22:00', 'Mezzanotte', '01:00'], answer: 1 },
      { q: '🍇 Quanti chicchi d’uva porta fortuna mangiare?', options: ['7', '12', '20'], answer: 1 },
      { q: '🎇 In che mese cade Capodanno?', options: ['Dicembre/Gennaio', 'Giugno', 'Ottobre'], answer: 0 },
      { q: '🥂 Cosa si stappa a mezzanotte?', options: ['Acqua', 'Spumante', 'Latte'], answer: 1 },
      { q: '📅 Quanti mesi ha un anno?', options: ['10', '12', '14'], answer: 1 },
      { q: '🎉 Come si chiama la notte del 31 dicembre?', options: ['Vigilia', 'San Silvestro', 'Ferragosto'], answer: 1 },
    ],
  },
  {
    id: 'estate', nome: 'Estate', emoji: '🏖️',
    descrizione: 'Spiaggia, gelati e sole: obblighi e quiz estivi.',
    obblighi: [
      '🏖️ Mima di nuotare in piscina per 20 secondi',
      '🍦 Fai finta di mangiare un gelato che si scioglie velocissimo',
      '🌊 Imita il rumore delle onde e del vento per 15 secondi',
      '🕶️ Cammina come in spiaggia con occhiali da sole immaginari',
      '🏐 Mima una partita di beach volley da solo',
      '☀️ Di’ 5 cose da mettere in valigia in 5 secondi',
      '🚣 Fai finta di remare una barca in mezzo al mare',
      '🍉 Presenta un’anguria come fosse il premio più grande del mondo',
    ],
    quiz: [
      { q: '🏖️ In che mese è Ferragosto?', options: ['Luglio', 'Agosto', 'Settembre'], answer: 1 },
      { q: '☀️ Qual è la stagione più calda?', options: ['Estate', 'Inverno', 'Autunno'], answer: 0 },
      { q: '🍦 Dove si tiene il gelato?', options: ['Cono', 'Piatto fondo', 'Bicchiere di carta'], answer: 0 },
      { q: '🌊 Come si chiama l’acqua salata grande?', options: ['Lago', 'Mare', 'Fiume'], answer: 1 },
      { q: '🕶️ Cosa protegge gli occhi dal sole?', options: ['Cappello', 'Occhiali da sole', 'Sciarpa'], answer: 1 },
      { q: '🏝️ Cosa circonda un’isola?', options: ['Montagne', 'Acqua', 'Deserto'], answer: 1 },
    ],
  },
  {
    id: 'halloween', nome: 'Halloween', emoji: '🎃',
    descrizione: 'Zucche, fantasmi e dolcetto o scherzetto: obblighi e quiz paurosi ma buffi.',
    obblighi: [
      '🎃 Fai la faccia da zucca di Halloween per 10 secondi',
      '👻 Cammina come un fantasma facendo “buuu” per la stanza',
      '🧛 Parla come un vampiro gentile per 1 minuto',
      '🍬 Di’ “dolcetto o scherzetto” in 3 voci diverse',
      '🦇 Imita un pipistrello che vola per 15 secondi',
      '🧙 Fai finta di mescolare una pozione magica e di’ gli ingredienti buffi',
      '🕷️ Mima un ragno che tesse la ragnatela',
      '🌕 Ulula alla luna come un lupo mannaro, piano piano',
    ],
    quiz: [
      { q: '🎃 Che verdura si intaglia ad Halloween?', options: ['Zucca', 'Carota', 'Patata'], answer: 0 },
      { q: '👻 In che giorno è Halloween?', options: ['31 ottobre', '25 dicembre', '1 gennaio'], answer: 0 },
      { q: '🍬 Cosa dicono i bambini alla porta?', options: ['Buongiorno', 'Dolcetto o scherzetto', 'Grazie'], answer: 1 },
      { q: '🦇 Che animale vola di notte?', options: ['Pipistrello', 'Gallina', 'Pinguino'], answer: 0 },
      { q: '🧛 Di cosa ha paura il vampiro?', options: ['Aglio', 'Pizza', 'Gelato'], answer: 0 },
      { q: '🕸️ Chi fa la ragnatela?', options: ['Ragno', 'Ape', 'Formica'], answer: 0 },
    ],
  },
];


// --- Bar/pub e viaggio di gruppo ---
const SFIDE_BAR = [
  'Quiz lampo: il tavolo che risponde prima vince il round!',
  'Mimo a sorpresa: un giocatore mima, il suo tavolo indovina in 30 secondi!',
  'Chi sono io: indovina il personaggio con sole 3 domande!',
  'Reazione veloce: chi tocca prima il telefono vince per il tavolo!',
  'Parola proibita: descrivi senza dire la parola, il tavolo indovina!',
  'Dadi battaglia: ogni tavolo tira un dado, numero più alto vince!',
  'Canta il ritornello: il tavolo che lo finisce meglio vince!',
  'Mimo di gruppo: tutto il tavolo indovina insieme!',
];
const SFIDE_VIAGGIO = [
  'Di una città con la lettera che dice la mascotte, a turno senza ripetere!',
  'Conta le auto rosse per un minuto: chi ne vede di più vince!',
  'Indovina la canzone dal primo verso cantato a voce!',
  'Parole in catena: ultima lettera diventa la prima della prossima!',
  'Vero o falso lampo: rispondi solo a voce, veloce!',
  'Chi vede prima una targa con il numero 7 vince il round!',
  'Racconta in 20 secondi la cosa più buffa del viaggio!',
  'Numeri a turno: chi dice un multiplo di 3 deve fare il verso di un animale!',
];

const MAX_SHOT = 4;

// Versione visibile in Impostazioni e nell'intestazione: serve a
// verificare sul telefono che l'ultima build sia davvero installata.
// Tenere allineata con app.json (version/versionCode) e package.json.
const APP_VERSION = '0.6.1'; // 0.6.1: redesign moderno vivace concentrato, grafica premium; tutti i giochi in catalogo con regole/turni/penalita.

// 0.4.5 modernizzazione: rete con timeout + dedupe richieste uguali
// in volo, cache breve risposte IA identiche. Nessun log, nessun
// segreto: viaggia solo la chiave PUBBLICA Supabase (sb_secret e
// chiave Gemini restano solo nei secret del server).
const richiesteInVolo = new Map<string, Promise<Response>>();
const cacheIaDado = new Map<string, { testo: string; scade: number }>();
async function fetchConTimeout(
  url: string, init: RequestInit = {}, timeoutMs = 10000, chiaveDedupe = '',
): Promise<Response> {
  const chiave = chiaveDedupe || `${init.method || 'GET'} ${url} ${typeof init.body === 'string' ? init.body : ''}`;
  const gia = richiesteInVolo.get(chiave);
  if (gia) return (await gia).clone();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const promessa = fetch(url, { ...init, signal: controller.signal })
    .finally(() => { clearTimeout(timer); richiesteInVolo.delete(chiave); });
  richiesteInVolo.set(chiave, promessa);
  return (await promessa).clone();
}
// Movimento ridotto del telefono: animazioni decorative ferme.
function useMovimentoRidotto() {
  const [ridotto, setRidotto] = useState(false);
  useEffect(() => {
    let vivo = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => { if (vivo) setRidotto(!!v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setRidotto);
    return () => { vivo = false; sub.remove(); };
  }, []);
  return ridotto;
}

// Punti classifiche: vittoria, obbligo fatto, acqua e torneo.
// MAI punti per bere più shot: lo shot non dà punti a nessuno.
const PUNTI = { vittoria: 10, obbligo: 5, acquaBicchiere: 2, torneo: 50, torneoSettimanale: 100, sfidaGiornaliera: 20, squadra: 10, obbligoSegreto: 15, obbligoMondiale: 25, coppia: 10, sfida1vs1: 20, compleanno: 10, bambini: 5, bar: 15, viaggio: 10 };

function puntiDa(vittorie: number, obblighi: number, acqua: number, tornei = 0) {
  return vittorie * PUNTI.vittoria + obblighi * PUNTI.obbligo
    + acqua * PUNTI.acquaBicchiere + tornei * PUNTI.torneo;
}
function puntiSerata(p: Player) {
  return puntiDa(p.wins, p.obblighiFatti, p.water);
}
function puntiStagione(p: Player) {
  return puntiDa(p.stagioneVittorie || 0, p.stagioneObblighi || 0,
    p.stagioneAcqua || 0, p.stagioneTornei || 0) + (p.stagionePuntiExtra || 0);
}

// --- Settimana del Torneo settimanale Lega: lunedì 00:00 - domenica 23:59 ---
function inizioSettimana(ms: number) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  const giorno = (d.getDay() + 6) % 7; // lunedì = 0
  d.setDate(d.getDate() - giorno);
  return d.getTime();
}
function chiaveSettimana(ms: number) {
  const d = new Date(inizioSettimana(ms));
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const gg = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${gg}`;
}
function formattaGiorno(ms: number) {
  return new Date(ms).toLocaleDateString('it-IT', {
    weekday: 'long', day: 'numeric', month: 'long',
  });
}
function contoAllaRovescia(ms: number) {
  if (ms <= 0) return 'settimana finita';
  const minuti = Math.floor(ms / 60000);
  const giorni = Math.floor(minuti / 1440);
  const ore = Math.floor((minuti % 1440) / 60);
  const min = minuti % 60;
  if (giorni > 0) return `${giorni} ${giorni === 1 ? 'giorno' : 'giorni'}, ${ore} ore e ${min} minuti`;
  if (ore > 0) return `${ore} ore e ${min} minuti`;
  return `${min} minuti`;
}

const LIVELLI_LEGA = [
  { nome: 'Bronzo', emoji: '🥉', soglia: 0, colore: '#A1887F' },
  { nome: 'Argento', emoji: '🥈', soglia: 100, colore: '#90A4AE' },
  { nome: 'Oro', emoji: '🥇', soglia: 300, colore: '#FFC107' },
  { nome: 'Diamante', emoji: '💎', soglia: 700, colore: '#4FC3F7' },
];

function livelloLega(punti: number) {
  let idx = 0;
  for (let i = 0; i < LIVELLI_LEGA.length; i++) {
    if (punti >= LIVELLI_LEGA[i].soglia) idx = i;
  }
  const livello = LIVELLI_LEGA[idx];
  const prossimo = LIVELLI_LEGA[idx + 1] || null;
  const avanzamento = prossimo
    ? Math.min(1, (punti - livello.soglia) / (prossimo.soglia - livello.soglia))
    : 1;
  return { livello, prossimo, avanzamento, mancanti: prossimo ? prossimo.soglia - punti : 0 };
}
const STORAGE_KEY = 'paga-pegno-stato-v2';
const CONFETTI = ['🎉', '🎊', '⭐', '🎈', '✨', '🏆', '🎲', '💧'];
const WHEEL_COLORS = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#00ACC1', '#1E88E5', '#8E24AA', '#D81B60'];

// Voce del dado/mascotte: come un UMANO che parla e scherza —
// naturale, chiara e comica, mai robotica e mai vocina stridula.
// Onestà: la voce è quella del telefono (TTS di sistema, gratis):
// scegliamo la migliore italiana disponibile e la facciamo parlare
// bene, ma non è una voce registrata né un attore.
// 1) Voce italiana più naturale sul telefono, cercata una volta e
//    tenuta in cache (Enhanced/natural/neural, it-IT preferito).
// 2) Tono e ritmo umani, piccole variazioni per umore e frase:
//    festa, urgenza ("Dai, sbrigati!") o scherzo tranquillo.
// 3) Testo pulito prima di parlare: via emoji e markdown, numeri
//    in parole, nomi leggibili, punteggiatura con pause vere.
// 4) Frasi corte in coda, una alla volta, come una persona.
type VoceDado = { id: string; nome: string; emoji: string; pitch: number; rate: number; descrizione: string };
// Personaggi con differenze piccole e umane: niente pitch estremi
// (prima bambino/nonno arrivavano a toni da cartone/robot).
const VOCI_DADO: VoceDado[] = [
  { id: 'uomo', nome: 'Uomo', emoji: '🧔', pitch: 0.97, rate: 0.96, descrizione: 'Voce da amico al tavolo, calda e sicura' },
  { id: 'donna', nome: 'Donna', emoji: '👩', pitch: 1.07, rate: 0.98, descrizione: 'Voce allegra e luminosa, risate assicurate' },
  { id: 'bambino', nome: 'Bambino buffo', emoji: '🧒', pitch: 1.22, rate: 1.0, descrizione: 'Vocina buffa e dispettosa, ma sempre chiara' },
  { id: 'nonno', nome: 'Nonno', emoji: '👴', pitch: 0.89, rate: 0.9, descrizione: 'Voce da nonno saggio che scherza con calma' },
];
let voceDadoSceltaId = 'uomo';
let voceItalianaId: string | undefined;
let voceItalianaNome = '';
let ricercaVoceItaliana: Promise<void> | null = null;
let voceItalianaPronta = false;
function cercaVoceItaliana(): Promise<void> {
  if (ricercaVoceItaliana) return ricercaVoceItaliana;
  ricercaVoceItaliana = (async () => {
    try {
      const voci = await Speech.getAvailableVoicesAsync();
      const italiane = (voci || []).filter(
        (v: any) => v && typeof v.language === 'string'
          && v.language.toLowerCase().replace('_', '-').startsWith('it'),
      );
      // Punteggio "umanità": Enhanced e nomi naturali/neural/premium
      // valgono di più; italiano d'Italia (it-IT) preferito; voci
      // compatte/robotiche penalizzate. A pari punti vince la prima.
      const punteggio = (v: any) => {
        const nome = String(v.name || '').toLowerCase();
        const id = String(v.identifier || '').toLowerCase();
        const tutto = nome + ' ' + id;
        let punti = 0;
        if (v.quality === 'Enhanced') punti += 50;
        if (/natural|neural|premium|enhanced|wavenet|studio|high.?quality/.test(tutto)) punti += 35;
        if (String(v.language).toLowerCase().replace('_', '-') === 'it-it') punti += 25;
        if (/local/.test(tutto)) punti += 4; // parte subito, anche offline
        if (/compact|robot|eloquence|espeak|low.?quality/.test(tutto)) punti -= 45;
        return punti;
      };
      const ordinate = [...italiane].sort((a, b) => punteggio(b) - punteggio(a));
      const migliore = ordinate[0];
      if (migliore && migliore.identifier) {
        voceItalianaId = migliore.identifier;
        voceItalianaNome = String(migliore.name || '');
      }
    } catch (e) {
      // Nessuna voce elencata: il telefono userà la sua predefinita.
    }
    voceItalianaPronta = true;
  })();
  return ricercaVoceItaliana;
}
// Precarica la scelta voce all'avvio: la prima battuta usa già la
// voce migliore, senza aspettare.
cercaVoceItaliana();

// Numeri in parole italiane (0-999): "3 shot su 4" letto come
// "tre shot su quattro" suona umano; cifre grandi restano cifre,
// il TTS le legge bene da solo.
function numeroInParole(n: number): string {
  const unita = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove',
    'dieci', 'undici', 'dodici', 'tredici', 'quattordici', 'quindici', 'sedici',
    'diciassette', 'diciotto', 'diciannove'];
  const decine = ['', '', 'venti', 'trenta', 'quaranta', 'cinquanta', 'sessanta', 'settanta', 'ottanta', 'novanta'];
  if (n < 20) return unita[n];
  if (n < 100) {
    const d = Math.floor(n / 10);
    const u = n % 10;
    if (!u) return decine[d];
    // ventuno, ventotto, trentuno... la vocale finale cade.
    const base = (u === 1 || u === 8) ? decine[d].slice(0, -1) : decine[d];
    return base + unita[u];
  }
  const c = Math.floor(n / 100);
  const resto = n % 100;
  const testa = c === 1 ? 'cento' : unita[c] + 'cento';
  if (!resto) return testa;
  // centotto, centottanta: "cento" perde la o davanti a o- (centouno resta).
  const restoParola = numeroInParole(resto);
  return (restoParola.startsWith('o') ? testa.slice(0, -1) : testa) + restoParola;
}

// Testo pronto da DIRE, non da leggere: via emoji/markdown/simboli,
// numeri e nomi in forma parlata, punteggiatura per le pause.
function testoPerVoce(testo: string, locale = 'it-IT'): string {
  const italiano = locale.toLowerCase().startsWith('it');
  let t = String(testo || '');
  // Markdown: link/immagini tengono solo il testo, via formattazioni.
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/\S+@\S+\.\S+/g, italiano ? ' email ' : ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`~#>]/g, ' ');
  // Emoji e simboli grafici: mai detti a voce.
  t = t.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, ' ')
    .replace(/[\u2600-\u27BF\u2B00-\u2BFF\uFE0F\u200D\u20E3]/g, ' ');
  if (italiano) {
    // Orari e punteggi "2v2" in forma parlata, prima dei numeri.
    t = t.replace(/\b(\d{1,2}):(\d{2})\b/g, (_m, h, min) =>
      Number(min) === 0
        ? `ore ${numeroInParole(Number(h))}`
        : `ore ${numeroInParole(Number(h))} e ${numeroInParole(Number(min))}`)
      .replace(/\b(\d+)\s*[vV]\s*(\d+)\b/g, (_m, a, b) =>
        `${Number(a) <= 999 ? numeroInParole(Number(a)) : a} contro ${Number(b) <= 999 ? numeroInParole(Number(b)) : b}`)
      .replace(/\b([1-9]|10)°/g, (_m, n) =>
        ['primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo'][Number(n) - 1])
      .replace(/\b1ª/g, 'prima').replace(/\b2ª/g, 'seconda').replace(/\b3ª/g, 'terza')
      // Decimali all'italiana: 2,99 -> due virgola novantanove.
      .replace(/\b(\d{1,3}),(\d{1,3})\b/g, (_m, a, b) =>
        `${numeroInParole(Number(a))} virgola ${numeroInParole(Number(b))}`)
      // Numeri interi fino a 999 in parole.
      .replace(/\b\d{1,3}\b/g, (m) => numeroInParole(Number(m)));
    // Abbreviazioni dette per intero.
    t = t.replace(/\bsig\.ra\b/gi, 'signora').replace(/\bsig\./gi, 'signor')
      .replace(/\bdott\./gi, 'dottor').replace(/\bprof\./gi, 'professor')
      .replace(/\becc\./gi, 'eccetera').replace(/\bes\./gi, 'per esempio');
  }
  // Simboli detti come parole (o pausa), mai letti come segni.
  t = t.replace(/%/g, italiano ? ' percento ' : ' percent ')
    .replace(/€/g, ' euro ').replace(/\$/g, italiano ? ' dollari ' : ' dollars ')
    .replace(/&/g, italiano ? ' e ' : ' and ')
    .replace(/\+/g, italiano ? ' più ' : ' plus ')
    .replace(/=/g, italiano ? ' uguale ' : ' equals ')
    .replace(/[•·|/\\]/g, ', ')
    .replace(/[@#^]/g, ' ')
    .replace(/[()[\]{}<>«»"]/g, ', ');
  // Nomi leggibili: MAIUSCOLO intero detto normale (non lettera per
  // lettera), trattini/underscore come spazio, lettere e cifre staccate.
  t = t.replace(/\b[A-ZÀ-Þ]{3,}\b/g, (m) =>
    ['IA', 'AI', 'TV', 'DJ'].includes(m) ? m : m.charAt(0) + m.slice(1).toLowerCase())
    .replace(/([A-Za-zÀ-ÿ])[-_]([A-Za-zÀ-ÿ])/g, '$1 $2')
    .replace(/([A-Za-zÀ-ÿ])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-zÀ-ÿ])/g, '$1 $2');
  if (italiano) {
    // Cifre liberate dai nomi (Sara2 -> Sara due) dette in parole.
    t = t.replace(/\b\d{1,3}\b/g, (m) => numeroInParole(Number(m)));
  }
  // Risate e lettere allungate in forma parlata: ahahah -> ah ah ah.
  t = t.replace(/\b(?:ah){2,}h?\b/gi, 'ah ah ah')
    .replace(/\b(?:eh){2,}h?\b/gi, 'eh eh eh')
    .replace(/([A-Za-zÀ-ÿ])\1{2,}/g, '$1$1');
  // Punteggiatura da pausa vera: niente !!! o ???, spazi giusti.
  t = t.replace(/\.{3,}/g, '…')
    .replace(/!{2,}/g, '!').replace(/\?{2,}/g, '?')
    .replace(/\s+([,.!?;:…])/g, '$1')
    .replace(/([,.!?;:])([A-Za-zÀ-ÿ])/g, '$1 $2')
    .replace(/,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[,;:\s]+/, '');
  if (t && !/[.!?…]$/.test(t)) t += '.';
  return t;
}

// Frasi corte da dire una alla volta: le lunghe si spezzano alle
// virgole, così il dado respira come una persona.
function frasiPerVoce(testo: string, locale = 'it-IT'): string[] {
  const pulito = testoPerVoce(testo, locale);
  if (!pulito) return [];
  const frasi = pulito.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g)
    ?.map((f) => f.trim()).filter(Boolean) || [pulito];
  const corte: string[] = [];
  frasi.forEach((frase) => {
    let resto = frase;
    while (resto.length > 90) {
      const taglio = Math.max(
        resto.lastIndexOf(', ', 90), resto.lastIndexOf('; ', 90),
        resto.lastIndexOf(': ', 90),
      );
      if (taglio < 30) break;
      corte.push(resto.slice(0, taglio + 1).trim());
      resto = resto.slice(taglio + 1).trim();
    }
    if (resto) corte.push(resto);
  });
  return corte;
}

type EspressioneVoce = 'scherzo' | 'festa' | 'urgente' | 'calma';
let parlaToken = 0;
function parla(
  testo: string,
  comica = true,
  locale = 'it-IT',
  espressione: EspressioneVoce = 'scherzo',
) {
  const token = ++parlaToken;
  // Voce già in cache: parla subito, in ordine con i jingle che
  // seguono in coda. Solo la primissima battuta aspetta (poco) la
  // ricerca voce, così non parte con la voce robotica di ripiego.
  if (!voceItalianaPronta) {
    Promise.race([
      cercaVoceItaliana(),
      new Promise((r) => setTimeout(r, 700)),
    ]).then(() => {
      if (token === parlaToken) parlaOra(testo, comica, locale, espressione);
    }).catch(() => {});
    return;
  }
  parlaOra(testo, comica, locale, espressione);
}
function parlaOra(
  testo: string,
  comica: boolean,
  locale: string,
  espressione: EspressioneVoce,
) {
    try {
      Speech.stop();
      // Espressioni umane: variazioni piccole, mai effetto robot.
      const stile = !comica || espressione === 'calma'
        ? { rate: 0.93, pitch: 0.99 }
        : espressione === 'urgente'
          ? { rate: 1.04, pitch: 1.06 }
          : espressione === 'festa'
            ? { rate: 1.0, pitch: 1.05 }
            : { rate: 0.97, pitch: 1.02 };
      const personaggio = VOCI_DADO.find((v) => v.id === voceDadoSceltaId) || VOCI_DADO[0];
      const frasi = frasiPerVoce(testo, locale);
      let ripiegoUsato = false;
      frasi.forEach((frase, idx) => {
        // Prosodia frase per frase: domande un filo più alte,
        // esclamazioni vivaci, puntini più lenti; micro-variazione
        // alternata così non suona tutto uguale e piatto.
        const variaPitch = [0, 0.015, -0.01, 0.01][idx % 4];
        const variaRate = [0, -0.01, 0.01, 0][idx % 4];
        const pitchFrase = frase.endsWith('?') ? 0.03
          : frase.endsWith('!') ? 0.02
            : frase.endsWith('…') ? -0.01 : 0;
        const rateFrase = frase.endsWith('…') ? -0.03
          : frase.endsWith('!') ? 0.01 : 0;
        const opzioni = {
          language: locale,
          voice: locale.toLowerCase().startsWith('it') ? voceItalianaId : undefined,
          rate: Math.min(1.08, Math.max(0.86, stile.rate * personaggio.rate + variaRate + rateFrase)),
          pitch: Math.min(1.32, Math.max(0.84, stile.pitch * personaggio.pitch + variaPitch + pitchFrase)),
          volume: 1,
        };
        Speech.speak(frase, {
          ...opzioni,
          onError: () => {
            // Voce scelta non partita: riprova una volta con la
            // voce predefinita del telefono, mai in silenzio.
            if (ripiegoUsato || !opzioni.voice) return;
            ripiegoUsato = true;
            try {
              Speech.speak(frase, { ...opzioni, voice: undefined });
            } catch (e) {}
          },
        });
      });
    } catch (e) {
      // La voce è un extra: se non parte, il gioco continua.
    }
}

function caso<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function mescola<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function nuovoGiocatore(name: string, indice = 0): Player {
  return {
    id: String(Date.now()) + Math.random().toString(16).slice(2),
    name,
    photo: '',
    avatarEmoji: AVATAR_EMOJI[indice % AVATAR_EMOJI.length],
    avatarColor: AVATAR_COLORI[indice % AVATAR_COLORI.length],
    bio: '',
    language: 'it',
    city: '',
    family: '', locale: '',
    country: '',
    sex: '',
    birthDate: '',
    showBirthDate: false,
    drinks: false, allergies: '', shots: 0, water: 0, wins: 0, obblighiFatti: 0,
    stagioneVittorie: 0, stagioneObblighi: 0, stagioneAcqua: 0, stagioneTornei: 0, stagionePuntiExtra: 0,
    chatWarnings: 0, chatBanned: false, chatBlocked: false, chatReports: 0,
  };
}

// Foto profilo tonda, oppure avatar emoji sul colore scelto.
const AvatarGiocatore = React.memo(function AvatarGiocatore({
  photo, emoji, colore, size = 54,
}: {
  photo?: string; emoji?: string; colore?: string; size?: number;
}) {
  if (photo) {
    return (
      <Image
        source={{ uri: photo }}
        style={{
          width: size, height: size, borderRadius: size / 2,
          borderWidth: 3, borderColor: colore || '#8E24AA', backgroundColor: '#ECEFF1',
        }}
      />
    );
  }
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2,
        backgroundColor: colore || '#8E24AA',
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 3, borderColor: '#FFFFFF',
      }}
    >
      <Text style={{ fontSize: Math.round(size * 0.52) }}>{emoji || '😀'}</Text>
    </View>
  );
});

function avatarDi(p: Player, size = 54) {
  return (
    <AvatarGiocatore photo={p.photo} emoji={p.avatarEmoji} colore={p.avatarColor} size={size} />
  );
}


// Dado vettoriale ultra-dettagliato: SVG scalabile (nitido a ogni
// dimensione, qualità 4K), gradienti, ombra, luce, smusso interno,
// texture per stile e puntini con volume. Memoizzato: si ridisegna
// solo se cambiano valore, stile, dimensione o livello.
const PUNTINI_DADO: Record<number, [number, number][]> = {
  1: [[200, 200]],
  2: [[118, 118], [282, 282]],
  3: [[112, 112], [200, 200], [288, 288]],
  4: [[116, 116], [284, 116], [116, 284], [284, 284]],
  5: [[112, 112], [288, 112], [200, 200], [112, 288], [288, 288]],
  6: [[114, 104], [286, 104], [114, 200], [286, 200], [114, 296], [286, 296]],
};
const DadoVettoriale = React.memo(function DadoVettoriale({ valore = 6, stile, size = 84, livello = 1, mascotte = false, animato = false, ritardo = 0 }: {
  valore?: number; stile: StileDado; size?: number; livello?: number; mascotte?: boolean;
  animato?: boolean; ritardo?: number;
}) {
  const movimentoRidotto = useMovimentoRidotto();
  const moto = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!animato || movimentoRidotto) { moto.setValue(0); return; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(moto, { toValue: 1, duration: 620, delay: ritardo, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(moto, { toValue: -1, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(moto, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [animato, movimentoRidotto, moto, ritardo]);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const punti = mascotte ? PUNTINI_DADO[4] : PUNTINI_DADO[Math.min(6, Math.max(1, valore))];
  const texture = () => {
    switch (stile.texture) {
      case 'oro': return (<>
        <Polygon points="40,330 150,40 230,40 120,330" fill="#FFFFFF" opacity={0.28} />
        <Polygon points="230,360 330,90 360,90 270,360" fill="#FFFFFF" opacity={0.16} />
        {[70, 150, 240, 320].map((x) => <Circle key={x} cx={x} cy={70 + (x % 90)} r={7} fill="#FFF59D" opacity={0.9} />)}
      </>);
      case 'neon': return (<>
        <Rect x={28} y={28} width={344} height={344} rx={76} fill="none" stroke={stile.accento} strokeWidth={5} opacity={0.85} />
        <Path d="M40 300 C130 220 190 360 360 250" fill="none" stroke="#18FFFF" strokeWidth={7} opacity={0.55} />
        <Path d="M40 120 C160 190 250 40 360 130" fill="none" stroke={stile.accento} strokeWidth={6} opacity={0.5} />
      </>);
      case 'arcobaleno': return (<>
        {['#EF5350', '#FFA726', '#FFEE58', '#66BB6A', '#42A5F5', '#AB47BC'].map((c, i) => (
          <Path key={c} d={`M-20 ${92 + i * 38} C110 ${42 + i * 38} 290 ${142 + i * 38} 420 ${82 + i * 38}`}
            fill="none" stroke={c} strokeWidth={20} opacity={0.42} />
        ))}
      </>);
      case 'diamante': return (<>
        <Polygon points="200,28 372,150 200,372 28,150" fill="#FFFFFF" opacity={0.22} />
        <Polygon points="200,28 300,150 200,372 100,150" fill="#FFFFFF" opacity={0.18} />
        <Path d="M28 150 H372 M200 28 L100 150 L200 372 L300 150 Z" fill="none" stroke="#FFFFFF" strokeWidth={4} opacity={0.65} />
      </>);
      case 'fuoco': return (<>
        {[70, 150, 235, 320].map((x, i) => (
          <Path key={x} d={`M${x} 372 C${x - 42} ${300 - i * 18} ${x + 28} ${250 - i * 22} ${x} ${165 - i * 16} C${x + 48} ${245 - i * 18} ${x + 42} ${315 - i * 12} ${x} 372 Z`}
            fill={i % 2 ? '#FF5722' : '#FF9800'} opacity={0.5} />
        ))}
        {[90, 180, 275, 340].map((x) => <Circle key={x} cx={x} cy={110 + (x % 70)} r={6} fill="#FFCC02" opacity={0.9} />)}
      </>);
      case 'oceano': return (<>
        {[0, 1, 2, 3].map((i) => (
          <Path key={i} d={`M-20 ${250 + i * 34} C70 ${215 + i * 34} 145 ${285 + i * 34} 225 ${250 + i * 34} C300 ${218 + i * 34} 360 ${278 + i * 34} 420 ${245 + i * 34}`}
            fill="none" stroke="#FFFFFF" strokeWidth={9} opacity={0.38} />
        ))}
        {[80, 165, 285].map((x) => <Circle key={x} cx={x} cy={92 + (x % 55)} r={13} fill="none" stroke="#FFFFFF" strokeWidth={4} opacity={0.55} />)}
      </>);
      case 'galassia': return (<>
        {[[70, 82], [145, 58], [250, 92], [330, 64], [92, 300], [205, 335], [318, 292], [355, 190], [52, 190]].map(([x, y], i) => (
          <Polygon key={i} points={`${x},${y - 14} ${x + 4},${y - 4} ${x + 14},${y} ${x + 4},${y + 4} ${x},${y + 14} ${x - 4},${y + 4} ${x - 14},${y} ${x - 4},${y - 4}`}
            fill="#FFFFFF" opacity={0.9} />
        ))}
        <Ellipse cx={200} cy={205} rx={150} ry={48} fill="none" stroke={stile.accento} strokeWidth={7} opacity={0.35}
          transform="rotate(-18 200 205)" />
      </>);
      default: return (<>
        <Polygon points="42,330 165,42 245,42 125,330" fill="#FFFFFF" opacity={0.5} />
        <Polygon points="250,360 345,120 368,120 282,360" fill="#FFFFFF" opacity={0.28} />
      </>);
    }
  };
  return (
    <Animated.View style={{
      width: size, height: size,
      transform: [
        { rotate: moto.interpolate({ inputRange: [-1, 1], outputRange: ['-4deg', '4deg'] }) },
        { translateY: moto.interpolate({ inputRange: [-1, 0, 1], outputRange: [size * 0.025, 0, -size * 0.045] }) },
        { scale: moto.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.985, 1, 1.035] }) },
      ],
    }}>
    <Svg width={size} height={size} viewBox="0 0 400 400" accessible={false} importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={`faccia${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={stile.luce} />
          <Stop offset="0.48" stopColor={stile.bg} />
          <Stop offset="1" stopColor={stile.ombra} />
        </LinearGradient>
        <LinearGradient id={`bordo${uid}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={stile.accento} />
          <Stop offset="0.5" stopColor={stile.bordo} />
          <Stop offset="1" stopColor={stile.ombra} />
        </LinearGradient>
        <RadialGradient id={`puntino${uid}`} cx="0.35" cy="0.3" r="0.85">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.95} />
          <Stop offset="0.28" stopColor={stile.faccia} />
          <Stop offset="1" stopColor={stile.ombra} />
        </RadialGradient>
        <RadialGradient id={`luce${uid}`} cx="0.28" cy="0.18" r="0.75">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.72} />
          <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={0.14} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={200} cy={378} rx={148} ry={17} fill="#000000" opacity={0.28} />
      <Rect x={24} y={18} width={352} height={352} rx={82} fill={`url(#faccia${uid})`}
        stroke={`url(#bordo${uid})`} strokeWidth={10 + livello * 2} />
      <Rect x={46} y={40} width={308} height={308} rx={66} fill="none"
        stroke="#FFFFFF" strokeWidth={5} opacity={0.55} />
      <Rect x={58} y={52} width={284} height={284} rx={58} fill="none"
        stroke={stile.ombra} strokeWidth={4} opacity={0.35} />
      {texture()}
      <Rect x={24} y={18} width={352} height={352} rx={82} fill={`url(#luce${uid})`} />
      <Ellipse cx={128} cy={82} rx={92} ry={34} fill="#FFFFFF" opacity={0.42}
        transform="rotate(-18 128 82)" />
      {!mascotte && punti.map(([x, y], i) => (
        <React.Fragment key={i}>
          <Circle cx={x + 5} cy={y + 8} r={43} fill="#000000" opacity={0.24} />
          <Circle cx={x} cy={y} r={43} fill={`url(#puntino${uid})`}
            stroke={stile.ombra} strokeWidth={4} />
          <Ellipse cx={x - 15} cy={y - 18} rx={16} ry={9} fill="#FFFFFF" opacity={0.85}
            transform={`rotate(-24 ${x - 15} ${y - 18})`} />
        </React.Fragment>
      ))}
      {mascotte && punti.map(([x, y], i) => (
        <Circle key={i} cx={x} cy={y} r={25} fill={stile.faccia} opacity={0.28} />
      ))}
    </Svg>
    </Animated.View>
  );
});

// Dado Maranza: personaggio comico street-dance con cappellino al
// contrario, catenina, due braccia con mani e due gambe con sneakers.
// Fa la wave (onda) con tutto il corpo: balla, cammina sul posto,
// saluta, indica, applaude in festa e punta il dito nelle penalità.
// Sempre simpatico, mai offensivo. Movimento ridotto = fermo.
const DadoVivo = React.memo(function DadoVivo({ size = 90, faccia = '😄', urgente = false }: {
  size?: number; faccia?: string; urgente?: boolean;
}) {
  const sguardo = useRef(new Animated.Value(0)).current;
  const ritmo = useRef(new Animated.Value(0)).current;
  const [palpebre, setPalpebre] = useState(false);
  const movimentoRidotto = useMovimentoRidotto();
  const [appAttiva, setAppAttiva] = useState(AppState.currentState === 'active');
  const grintoso = urgente || faccia === '😤';
  const festa = ['🏆', '🎉', '🎁', '🤣', '😂'].includes(faccia);
  const dorme = faccia === '😴' || faccia === '🤐';
  useEffect(() => {
    const sub = AppState.addEventListener('change', (stato) => setAppAttiva(stato === 'active'));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (movimentoRidotto || !appAttiva) {
      sguardo.setValue(0); ritmo.setValue(0); setPalpebre(false); return;
    }
    const loopSguardo = Animated.loop(Animated.sequence([
      Animated.timing(sguardo, { toValue: 1, duration: 1400, useNativeDriver: true }),
      Animated.timing(sguardo, { toValue: -1, duration: 1400, useNativeDriver: true }),
      Animated.timing(sguardo, { toValue: 0, duration: 900, useNativeDriver: true }),
    ]));
    // Un ciclo completo di wave: onda da sinistra a destra e ritorno.
    const durata = festa ? 950 : grintoso ? 760 : dorme ? 2600 : 1700;
    const loopBallo = Animated.loop(Animated.timing(ritmo, {
      toValue: 1, duration: durata, useNativeDriver: true,
    }));
    loopSguardo.start(); loopBallo.start();
    let riapri: ReturnType<typeof setTimeout> | undefined;
    const battito = setInterval(() => {
      setPalpebre(true);
      riapri = setTimeout(() => setPalpebre(false), 140);
    }, 2800);
    return () => {
      loopSguardo.stop(); loopBallo.stop(); clearInterval(battito);
      if (riapri) clearTimeout(riapri);
    };
  }, [sguardo, ritmo, movimentoRidotto, appAttiva, festa, grintoso, dorme]);
  const bocca = grintoso ? '︵' : '◡';
  const cubo = size * 0.74;
  const occhio = (sinistro: boolean) => (
    <View style={{
      width: cubo * 0.24, height: cubo * 0.24, borderRadius: cubo * 0.12,
      backgroundColor: '#FFFFFF', borderWidth: Math.max(2, cubo * 0.03),
      borderColor: '#263238', alignItems: 'center', justifyContent: 'center',
      overflow: 'hidden',
    }}>
      {palpebre || dorme ? (
        <View style={{ width: cubo * 0.16, height: Math.max(3, cubo * 0.035), backgroundColor: '#263238', borderRadius: 99 }} />
      ) : (
        <Animated.View style={{
          width: cubo * 0.11, height: cubo * 0.11, borderRadius: cubo * 0.055,
          backgroundColor: '#263238',
          transform: [{ translateX: sguardo.interpolate({ inputRange: [-1, 1], outputRange: [-cubo * 0.045, cubo * 0.045] }) }],
        }} />
      )}
      {grintoso && (
        <View style={{
          position: 'absolute', top: cubo * 0.015, width: cubo * 0.2,
          height: Math.max(3, cubo * 0.04), backgroundColor: '#263238', borderRadius: 99,
          transform: [{ rotate: sinistro ? '24deg' : '-24deg' }],
        }} />
      )}
    </View>
  );
  // Wave: le braccia si alzano una dopo l'altra come un'onda.
  // Festa = applauso + salti. Penalità = dito puntato + piede che batte.
  const rotBraccioSx = ritmo.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: festa ? ['-35deg', '-8deg', '-35deg', '-8deg', '-35deg']
      : grintoso ? ['38deg', '30deg', '38deg', '30deg', '38deg']
      : dorme ? ['28deg', '24deg', '28deg', '24deg', '28deg']
      : ['-72deg', '-18deg', '34deg', '-18deg', '-72deg'],
  });
  const rotBraccioDx = ritmo.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: festa ? ['8deg', '35deg', '8deg', '35deg', '8deg']
      : grintoso ? ['-78deg', '-64deg', '-78deg', '-64deg', '-78deg']
      : dorme ? ['-24deg', '-28deg', '-24deg', '-28deg', '-24deg']
      : ['18deg', '-72deg', '-18deg', '34deg', '18deg'],
  });
  const ondaCorpo = ritmo.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: festa ? ['-3deg', '3deg', '-3deg', '3deg', '-3deg']
      : grintoso ? ['-2deg', '2deg', '-2deg', '2deg', '-2deg']
      : dorme ? ['-1deg', '1deg', '-1deg', '1deg', '-1deg']
      : ['-6deg', '0deg', '6deg', '0deg', '-6deg'],
  });
  const salto = ritmo.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: festa ? [0, -size * 0.055, 0, -size * 0.055, 0]
      : dorme ? [0, -size * 0.006, 0, -size * 0.006, 0]
      : [0, -size * 0.028, 0, -size * 0.028, 0],
  });
  const passoSx = ritmo.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: dorme ? [0, 0, 0, 0, 0]
      : [0, -size * 0.045, 0, 0, 0],
  });
  const passoDx = ritmo.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: dorme ? [0, 0, 0, 0, 0]
      : grintoso ? [0, 0, -size * 0.05, 0, 0]
      : [0, 0, 0, -size * 0.045, 0],
  });
  const braccio = (sinistro: boolean) => (
    <Animated.View style={{
      position: 'absolute', top: size * 0.34, zIndex: 3,
      [sinistro ? 'left' : 'right']: -size * 0.015,
      width: size * 0.3, height: size * 0.15,
      transform: [{ rotate: sinistro ? rotBraccioSx : rotBraccioDx }],
    } as any}>
      <Svg width={size * 0.3} height={size * 0.15} viewBox="0 0 120 60"
        accessible={false} importantForAccessibility="no-hide-descendants">
        <Rect x={sinistro ? 34 : 8} y={22} width={58} height={17} rx={8.5}
          fill={sinistro ? '#7C3AED' : '#F97316'} stroke="#263238" strokeWidth={3} />
        <Rect x={sinistro ? 76 : 28} y={20} width={14} height={21} rx={6}
          fill="#FACC15" stroke="#263238" strokeWidth={3} />
        <Circle cx={sinistro ? 22 : 98} cy={30} r={17} fill="#FFFFFF"
          stroke="#263238" strokeWidth={3.5} />
        {[0, 1, 2].map((i) => (
          <Circle key={i} cx={(sinistro ? 10 : 110) + (sinistro ? i * 9 : -i * 9)}
            cy={16 + (i === 1 ? -4 : 0)} r={6.5} fill="#FFFFFF"
            stroke="#263238" strokeWidth={3} />
        ))}
      </Svg>
    </Animated.View>
  );
  const gamba = (sinistra: boolean) => (
    <Animated.View style={{
      position: 'absolute', bottom: 0, zIndex: 2,
      left: sinistra ? size * 0.24 : size * 0.55,
      width: size * 0.22, height: size * 0.24,
      transform: [{ translateY: sinistra ? passoSx : passoDx }],
    }}>
      <Svg width={size * 0.22} height={size * 0.24} viewBox="0 0 88 96"
        accessible={false} importantForAccessibility="no-hide-descendants">
        <Rect x={30} y={0} width={24} height={52} rx={10}
          fill={sinistra ? '#2563EB' : '#7C3AED'} stroke="#263238" strokeWidth={3.5} />
        <Rect x={30} y={42} width={24} height={12} fill="#FACC15" />
        <Path d={sinistra
          ? 'M18 58 Q14 84 38 86 L74 86 Q86 86 84 74 Q82 62 62 58 L42 52 Q24 50 18 58 Z'
          : 'M70 58 Q74 84 50 86 L14 86 Q2 86 4 74 Q6 62 26 58 L46 52 Q64 50 70 58 Z'}
          fill={sinistra ? '#F97316' : '#06B6D4'} stroke="#263238" strokeWidth={3.5} />
        <Rect x={8} y={80} width={72} height={10} rx={5} fill="#FFFFFF"
          stroke="#263238" strokeWidth={3} />
        <Path d="M34 62 L54 62 M36 70 L56 70" stroke="#FFFFFF" strokeWidth={5}
          strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={{
      width: size, height: size,
    }}>
      {gamba(true)}{gamba(false)}
      <Animated.View style={{
        position: 'absolute', left: size * 0.13, top: size * 0.015, zIndex: 2,
        width: cubo, height: cubo, alignItems: 'center', justifyContent: 'center',
        transform: [{ rotate: ondaCorpo }, { translateY: salto }],
      }}>
        <View style={{ position: 'absolute', left: 0, top: 0 }}>
          <DadoVettoriale mascotte animato={!dorme} size={cubo} livello={3}
            stile={grintoso ? STILI_DADI[1] : STILI_DADI[0]} />
        </View>
        {/* Cappellino al contrario + catenina: stile street comico. */}
        <Svg width={cubo} height={cubo * 0.34} viewBox="0 0 300 102"
          style={{ position: 'absolute', top: -cubo * 0.045, left: 0, zIndex: 4 }}
          accessible={false} importantForAccessibility="no-hide-descendants">
          <Path d="M62 72 Q72 18 150 14 Q228 18 238 72 Z" fill="#7C3AED"
            stroke="#263238" strokeWidth={5} />
          <Path d="M62 72 Q150 48 238 72 L238 84 Q150 62 62 84 Z" fill="#F97316"
            stroke="#263238" strokeWidth={4} />
          <Ellipse cx={52} cy={78} rx={48} ry={13} fill="#06B6D4"
            stroke="#263238" strokeWidth={4} transform="rotate(-8 52 78)" />
          <Circle cx={150} cy={14} r={11} fill="#FACC15" stroke="#263238" strokeWidth={4} />
          <Path d="M105 28 Q150 8 195 28" fill="none" stroke="#FFFFFF"
            strokeWidth={7} strokeLinecap="round" opacity={0.75} />
        </Svg>
        <View style={{ flexDirection: 'row', gap: cubo * 0.12, marginTop: cubo * 0.1, zIndex: 3 }}>
          {occhio(true)}{occhio(false)}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: cubo * 0.08, zIndex: 3 }}>
          <Text style={{ fontSize: cubo * 0.15 }}>🌸</Text>
          <Text style={{
            fontSize: festa ? cubo * 0.4 : cubo * 0.33, lineHeight: cubo * 0.4,
            fontWeight: '900', color: '#263238',
            transform: [{ rotate: grintoso ? '180deg' : '0deg' }],
          }}>{bocca}</Text>
          <Text style={{ fontSize: cubo * 0.15 }}>🌸</Text>
        </View>
        <Svg width={cubo * 0.52} height={cubo * 0.2} viewBox="0 0 160 62"
          style={{ position: 'absolute', bottom: cubo * 0.015, zIndex: 3 }}
          accessible={false} importantForAccessibility="no-hide-descendants">
          <Path d="M14 6 Q80 62 146 6" fill="none" stroke="#FACC15"
            strokeWidth={9} strokeLinecap="round" />
          <Path d="M14 6 Q80 62 146 6" fill="none" stroke="#B45309"
            strokeWidth={3} strokeDasharray="7 8" strokeLinecap="round" />
          <Circle cx={80} cy={47} r={13} fill="#FACC15" stroke="#B45309" strokeWidth={4} />
        </Svg>
        <Text style={{ position: 'absolute', bottom: cubo * 0.13, fontSize: cubo * 0.16, zIndex: 4 }}>{faccia}</Text>
      </Animated.View>
      {braccio(true)}{braccio(false)}
    </View>
  );
});

// Bottone colorato con gradiente simulato (due toni) ed effetto pressione.
const Bottone = React.memo(function Bottone({
  testo, colori, onPress, piccolo,
}: {
  testo: string; colori: [string, string]; onPress: () => void; piccolo?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={testo.replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/gu, '').replace(/\s+/g, ' ').trim() || testo}
      style={({ pressed }) => [
        styles.btn,
        piccolo && styles.btnPiccolo,
        {
          backgroundColor: colori[0],
          borderBottomColor: colori[1],
          transform: [{ scale: pressed ? 0.95 : 1 }, { translateY: pressed ? 3 : 0 }],
          borderBottomWidth: pressed ? 2 : 7,
        },
      ]}
    >
      <View style={styles.btnGloss} />
      <Text maxFontSizeMultiplier={1.6} style={[styles.btnText, piccolo && styles.btnTextPiccolo]}>{testo}</Text>
    </Pressable>
  );
});


// Impostazioni tipo telefono: lista pulita bianco/nero, righe con
// icona + nome a sinistra e interruttore SÌ/NO grande a destra.
const InterruttoreSiNo = React.memo(function InterruttoreSiNo({
  value, onChange, disabled,
}: {
  value: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={value ? 'Sì, attivo. Tocca per spegnere' : 'No, spento. Tocca per accendere'}
      style={[
        styles.siNoTrack,
        value ? styles.siNoTrackOn : styles.siNoTrackOff,
        disabled && styles.siNoDisabled,
      ]}
    >
      {value ? (
        <>
          <Text style={[styles.siNoText, styles.siNoTextOn]}>SÌ</Text>
          <View style={[styles.siNoKnob, styles.siNoKnobOn]} />
        </>
      ) : (
        <>
          <View style={[styles.siNoKnob, styles.siNoKnobOff]} />
          <Text style={[styles.siNoText, styles.siNoTextOff]}>NO</Text>
        </>
      )}
    </Pressable>
  );
});

const RigaImpostazione = React.memo(function RigaImpostazione({
  icona, nome, descrizione, valore, onPress, children,
}: {
  icona: string; nome: string; descrizione?: string; valore?: string;
  onPress?: () => void; children?: React.ReactNode;
}) {
  const contenuto = (
    <>
      <View style={styles.impostazioneIconaBox}>
        <Text style={styles.impostazioneIcona}>{icona}</Text>
      </View>
      <View style={styles.impostazioneTesti}>
        <Text style={styles.impostazioneNome}>{nome}</Text>
        {!!descrizione && <Text style={styles.impostazioneDescrizione}>{descrizione}</Text>}
      </View>
      {!!valore && <Text style={styles.impostazioneValore}>{valore}</Text>}
      {children}
      {!!onPress && <Text style={styles.impostazioneFreccia}>›</Text>}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={valore ? `${nome}: ${valore}` : nome}
        style={({ pressed }) => [styles.impostazioneRiga, pressed && styles.impostazioneRigaPremuta]}
      >
        {contenuto}
      </Pressable>
    );
  }
  return <View style={styles.impostazioneRiga}>{contenuto}</View>;
});

const GruppoImpostazioni = React.memo(function GruppoImpostazioni({
  titolo, children,
}: {
  titolo: string; children: React.ReactNode;
}) {
  return (
    <View style={styles.impostazioniGruppoWrap}>
      <Text style={styles.impostazioniGruppoTitolo}>{titolo}</Text>
      <View style={styles.impostazioniGruppo}>{children}</View>
    </View>
  );
});

const OpzioneImpostazione = React.memo(function OpzioneImpostazione({
  nome, descrizione, selezionata, onPress,
}: {
  nome: string; descrizione?: string; selezionata: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="radio"
      accessibilityState={{ selected: selezionata }}
      accessibilityLabel={nome}
      style={({ pressed }) => [
        styles.impostazioneOpzione,
        selezionata && styles.impostazioneOpzioneSelezionata,
        pressed && styles.impostazioneRigaPremuta,
      ]}
    >
      <View style={[styles.impostazioneCheck, selezionata && styles.impostazioneCheckOn]}>
        <Text style={[styles.impostazioneCheckText, selezionata && styles.impostazioneCheckTextOn]}>
          {selezionata ? '✓' : ''}
        </Text>
      </View>
      <View style={styles.impostazioneTesti}>
        <Text style={[styles.impostazioneNome, selezionata && styles.impostazioneNomeOn]}>{nome}</Text>
        {!!descrizione && (
          <Text style={[styles.impostazioneDescrizione, selezionata && styles.impostazioneDescrizioneOn]}>
            {descrizione}
          </Text>
        )}
      </View>
    </Pressable>
  );
});

// Pioggia di coriandoli emoji quando scatta obbligo o vittoria.
const Coriandoli = React.memo(function Coriandoli({ burst }: { burst: number }) {
  const movimentoRidotto = useMovimentoRidotto();
  const anims = useRef(
    Array.from({ length: 18 }, () => ({
      y: new Animated.Value(-60),
      x: Math.random() * 320,
      emoji: caso(CONFETTI),
      rot: new Animated.Value(0),
    })),
  ).current;

  useEffect(() => {
    if (!burst || movimentoRidotto) return;
    anims.forEach((a, i) => {
      a.y.setValue(-60);
      a.rot.setValue(0);
      Animated.parallel([
        Animated.timing(a.y, {
          toValue: 640, duration: 1500 + (i % 5) * 220,
          delay: (i % 6) * 90, easing: Easing.in(Easing.quad), useNativeDriver: true,
        }),
        Animated.timing(a.rot, {
          toValue: 1, duration: 1600, delay: (i % 6) * 90, useNativeDriver: true,
        }),
      ]).start();
    });
  }, [burst, movimentoRidotto]);

  if (!burst || movimentoRidotto) return null;
  return (
    <View pointerEvents="none" style={styles.confettiLayer}>
      {anims.map((a, i) => (
        <Animated.Text
          key={i}
          style={{
            position: 'absolute', left: a.x, top: 0, fontSize: 26,
            transform: [
              { translateY: a.y },
              { rotate: a.rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
            ],
          }}
        >
          {a.emoji}
        </Animated.Text>
      ))}
    </View>
  );
});

const PROVA_GIORNI = 3;
const PROVA_MS = PROVA_GIORNI * 24 * 60 * 60 * 1000;
// Trofeo grande del campione settimanale: 1 mese Premium gratis locale.
const PREMIO_CAMPIONE_GIORNI = 30;
const PREMIO_CAMPIONE_MS = PREMIO_CAMPIONE_GIORNI * 24 * 60 * 60 * 1000;

function formattaData(ms: number) {
  return new Date(ms).toLocaleString('it-IT', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

export default function App() {
  const [players, setPlayers] = useState<Player[]>([
    { ...nuovoGiocatore('Amine', 0), id: 'p1' },
    { ...nuovoGiocatore('Amico', 1), id: 'p2' },
  ]);
  const [newName, setNewName] = useState('');
  const [alcoholMode, setAlcoholMode] = useState(false);
  // Modalità alcol a pagamento (anteprima): sblocco futuro a pagamento,
  // per ora solo prova creatore. Gratis = sempre senza alcol.
  const [alcolProvaCreatore, setAlcolProvaCreatore] = useState(false);
  const [selectedId, setSelectedId] = useState('p1');
  const [obbligo, setObbligo] = useState('');
  const [obbligoPerId, setObbligoPerId] = useState('');
  // Obbligo di squadra: più giocatori pagano pegno insieme.
  const [obbligoPerIds, setObbligoPerIds] = useState<string[]>([]);
  const [messaggio, setMessaggio] = useState(BATTUTE[0]);
  const [screen, setScreen] = useState<Screen>('casa');
  // Entrata fluida schermate: fade + salita leggera, native driver.
  const entrata = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    entrata.setValue(0);
    Animated.timing(entrata, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [screen, entrata]);
  // 0.4.0: filtro piramide, pre-partita, partita a round, penalità.
  const [filtroHome, setFiltroHome] = useState<'family' | 'serata'>('serata');
  const [preGiocoId, setPreGiocoId] = useState<Screen>('ruota');
  const [partita, setPartita] = useState<PartitaStato | null>(null);
  const [penalita, setPenalita] = useState<PenalitaStato | null>(null);
  const [penalitaMostra, setPenalitaMostra] = useState(false);
  // 0.4.1: sorprese, offline/coda, realtime/cloud anteprima, sicurezza.
  const [sorpreseAttive, setSorpreseAttive] = useState(true);
  const [frequenzaSorprese, setFrequenzaSorprese] = useState<FrequenzaSorprese>('normale');
  const [sorpresa, setSorpresa] = useState<Sorpresa | null>(null);
  const [offlineMode, setOfflineMode] = useState(false);
  const [codaSync, setCodaSync] = useState<AzioneCoda[]>([]);
  const [syncStato, setSyncStato] = useState('Locale: progressi salvati sul telefono.');
  const [realtimeAttivo, setRealtimeAttivo] = useState(false);
  const [cloudAttivo, setCloudAttivo] = useState(false);
  const [realtimeStato, setRealtimeStato] = useState('Spento: nessuna connessione finta.');
  const realtimeRef = useRef<any>(null);
  const [backupCodice, setBackupCodice] = useState('');
  const [importCodice, setImportCodice] = useState('');
  const [segnalazioni, setSegnalazioni] = useState<Segnalazione[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsLocali>(ANALYTICS_VUOTI);
  // Impostazioni tipo telefono: una sola scelta aperta alla volta.
  const [impostazioneAperta, setImpostazioneAperta] = useState<string | null>(null);
  const [classificaTab, setClassificaTab] = useState<'amici' | 'lega' | 'mondiale'>('amici');
  // Lingua principale dell'app + filtro lingua per le stanze Online.
  // 'mia' = solo la mia lingua, 'tutte' = tutte le lingue, o un codice lingua.
  const [appLanguage, setAppLanguage] = useState('it');
  const [onlineFilter, setOnlineFilter] = useState<string>('mia');
  const [onlineSearching, setOnlineSearching] = useState(false);
  // Account/Registrazione: profilo pronto locale, nessun login vero ancora.
  const [account, setAccount] = useState<AccountProfile>({
    provider: '', email: '', name: '', bio: '', language: 'it', savedAt: 0,
  });
  const [accountMsg, setAccountMsg] = useState('');
  // Prova Premium locale di 3 giorni: salviamo solo la data di inizio
  // (millisecondi) in AsyncStorage. Nessun pagamento vero, nessuna carta.
  // Scaduti i 3 giorni si torna automaticamente alla versione gratis.
  const [premiumTrialStart, setPremiumTrialStart] = useState<number | null>(null);
  // Mese Premium gratis vinto dal campione settimanale (scadenza locale) +
  // dadi personalizzati e sfondo scelti, salvati sul telefono.
  const [premiumRewardUntil, setPremiumRewardUntil] = useState<number | null>(null);
  const [diceStyleId, setDiceStyleId] = useState('classico');
  const [backgroundId, setBackgroundId] = useState('crema');
  // Personalizza: scheda Dadi/Sfondi, livelli carte e punti già spesi.
  const [personalizzaTab, setPersonalizzaTab] = useState<'dadi' | 'sfondi'>('dadi');
  const [livelliCarte, setLivelliCarte] = useState<Record<string, number>>({});
  const [puntiSpesiCarte, setPuntiSpesiCarte] = useState(0);
  const [premiumNow, setPremiumNow] = useState(() => Date.now());
  const [storageReady, setStorageReady] = useState(false);
  const ultimoSalvataggioRef = useRef('');
  const [burst, setBurst] = useState(0);

  // Chat di partita: pannello apribile durante i giochi, chi scrive si
  // sceglie tra i giocatori, storico della serata salvato sul telefono.
  const [chatOpen, setChatOpen] = useState(false);
  const [chatAuthorId, setChatAuthorId] = useState('p1');
  const [chatText, setChatText] = useState('');
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  // Filtro insulti/parole cattive: 'normale' copre con le stelle,
  // 'forte' blocca il messaggio. Bambini = massimo sempre.
  const [chatFilterLevel, setChatFilterLevel] = useState<LivelloFiltroChat>('normale');
  const [chatAvvisoMsg, setChatAvvisoMsg] = useState('');
  // Qualità: tutorial, modalità notte, suoni/musica, ricerca e
  // preferiti giochi. Scelte salvate sul telefono in AsyncStorage.
  const [tutorialDone, setTutorialDone] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [nightMode, setNightMode] = useState<'auto' | 'giorno' | 'notte'>('auto');
  const [altoContrasto, setAltoContrasto] = useState(false);
  const [lettoreSchermo, setLettoreSchermo] = useState(false);
  const [bloccoBiometrico, setBloccoBiometrico] = useState(false);
  const [appBloccata, setAppBloccata] = useState(true);
  const [sicurezzaStato, setSicurezzaStato] = useState('Dati sensibili piccoli: SecureStore del telefono.');
  const [backupPassword, setBackupPassword] = useState('');
  const [soundsOn, setSoundsOn] = useState(true);
  const [favoriteGames, setFavoriteGames] = useState<string[]>([]);
  const [gameSearch, setGameSearch] = useState('');
  const [gameSearchDebounced, setGameSearchDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setGameSearchDebounced(gameSearch), 250);
    return () => clearTimeout(t);
  }, [gameSearch]);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [flyingEmoji, setFlyingEmoji] = useState<
    { id: string; emoji: string; x: number; anim: Animated.Value }[]
  >([]);

  // Animazioni
  const wheelRot = useRef(new Animated.Value(0)).current;
  const wheelDeg = useRef(0);
  const [wheelSpinning, setWheelSpinning] = useState(false);
  const diceBounce = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!premiumTrialStart && !premiumRewardUntil) return;
    setPremiumNow(Date.now());
    const tick = setInterval(() => setPremiumNow(Date.now()), 60 * 1000);
    return () => clearInterval(tick);
  }, [premiumTrialStart, premiumRewardUntil]);

  // Timer penalità/riscatto chiaro: a zero niente punizione forzata,
  // restano sempre Passa e riscatto lampo.
  useEffect(() => {
    if (!penalita || penalita.secondi <= 0) return;
    const t = setTimeout(() => {
      setPenalita((prev) => {
        if (!prev || prev.secondi <= 0) return prev;
        const secondi = prev.secondi - 1;
        if (secondi === 0) parla('Tempo finito! Puoi passare o fare il riscatto lampo. Nessun blocco.');
        return { ...prev, secondi };
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [penalita]);

  // Mascotte animata: saltella solo dove si vede (Home / Dado che parla),
  // così nelle altre schermate non gira nessuna animazione inutile.
  useEffect(() => {
    if (screen !== 'casa' && screen !== 'mascotte') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(mascotBounce, { toValue: -14, duration: 420, useNativeDriver: true }),
        Animated.timing(mascotBounce, { toValue: 0, duration: 420, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [screen]);


  // Dadi
  const [diceCount, setDiceCount] = useState(2);
  const [dice, setDice] = useState<number[]>([1, 6]);
  const [diceRolling, setDiceRolling] = useState(false);
  const [diceHistory, setDiceHistory] = useState<string[]>([]);


  // Quiz
  const [quizIdx, setQuizIdx] = useState(0);
  const [quizTurn, setQuizTurn] = useState(0);
  const [quizScore, setQuizScore] = useState<Record<string, number>>({});
  const [quizFeedback, setQuizFeedback] = useState('');

  // Verità o Obbligo
  const [veritaTesto, setVeritaTesto] = useState('');

  // Reazione veloce
  const [reactionState, setReactionState] = useState<'idle' | 'wait' | 'go' | 'early'>('idle');
  const [reactionTimes, setReactionTimes] = useState<(number | null)[]>([null, null]);
  const [reactionTurn, setReactionTurn] = useState(0);
  const reactionStart = useRef(0);
  const reactionTimer = useRef<any>(null);

  // Torneo a eliminazione
  const [torneoRound, setTorneoRound] = useState<Player[][]>([]);
  const [torneoWinners, setTorneoWinners] = useState<Player[]>([]);
  const [torneoChampion, setTorneoChampion] = useState('');
  // Torneo settimanale Lega: iscritti presenti, lingua, campioni salvati.
  const [weeklyEntrants, setWeeklyEntrants] = useState<string[]>([]);
  const [weeklyLanguage, setWeeklyLanguage] = useState('it');
  const [weeklyChampions, setWeeklyChampions] = useState<WeeklyChampion[]>([]);
  const [torneoSettimanaleAttivo, setTorneoSettimanaleAttivo] = useState(false);
  // Amici/inviti, notifiche locali, tema scelto: salvati sul telefono.
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendName, setFriendName] = useState('');
  const [friendLanguage, setFriendLanguage] = useState('it');
  // 0.4.3 referral locale: codice stabile, inviti condivisi e
  // giocatori portati segnati sul telefono. Premi solo anteprima.
  const [codiceReferral, setCodiceReferral] = useState(
    () => `PEGNO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
  const [invitiCondivisi, setInvitiCondivisi] = useState(0);
  const [giocatoriPortati, setGiocatoriPortati] = useState<string[]>([]);
  const [nomePortato, setNomePortato] = useState('');
  const [condivisioniFatte, setCondivisioniFatte] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [themeId, setThemeId] = useState('classico');
  // Secondo gruppo "tutti e 5": squadre, obblighi dei giocatori,
  // sfida giornaliera, medaglie (derivate) e festa grande.
  const [teams, setTeams] = useState<Team[]>([]);
  const [customObblighi, setCustomObblighi] = useState<CustomObbligo[]>([]);
  const [customObbligoText, setCustomObbligoText] = useState('');
  // 0.4.2: mazzi/carte personalizzati, salvati in locale.
  const [mazziPersonalizzati, setMazziPersonalizzati] = useState<MazzoPersonalizzato[]>(MAZZI_DEFAULT);
  const [cartePersonalizzate, setCartePersonalizzate] = useState<CartaPersonalizzata[]>([]);
  const [mazzoTab, setMazzoTab] = useState<CategoriaMazzo>('serata');
  const [mazzoSelezionatoId, setMazzoSelezionatoId] = useState('mazzo-serata');
  const [nuovoMazzoNome, setNuovoMazzoNome] = useState('');
  const [mazzoInModificaId, setMazzoInModificaId] = useState('');
  const [mostraFormCarta, setMostraFormCarta] = useState(false);
  const [cartaInModificaId, setCartaInModificaId] = useState('');
  const [cartaTipo, setCartaTipo] = useState<TipoCarta>('obbligo');
  const [cartaTesto, setCartaTesto] = useState('');
  const [cartaOpzioni, setCartaOpzioni] = useState<string[]>(['', '', '']);
  const [cartaRisposta, setCartaRisposta] = useState(0);
  const [dailyDone, setDailyDone] = useState<Record<string, DailyRecord>>({});
  const [statistichePersonali, setStatistichePersonali] = useState<StatistichePersonali>({});
  const [festaNames, setFestaNames] = useState('');
  const [festaTurn, setFestaTurn] = useState(0);
  const [festaSecondi, setFestaSecondi] = useState(30);
  const [festaRunning, setFestaRunning] = useState(false);
  // Gruppo unicità: voce comica col nome, città, obbligo segreto,
  // ruota della vergogna, serata a tema automatica.
  const [voceComicaAttiva, setVoceComicaAttiva] = useState(true);
  // Dado parlante: fumetto + voce comica chiara, reazioni a tutti i
  // giocatori e richiami "Dai, sbrigati!" se uno è lento. Interruttore
  // salvato sul telefono; ogni tocco azzera il timer di inattività.
  const [dadoParlanteAttivo, setDadoParlanteAttivo] = useState(true);
  const [dadoMsg, setDadoMsg] = useState('Ciao! Chi perde paga pegno, io commento tutto! 🎲');
  const [dadoFace, setDadoFace] = useState('😄');
  const [dadoUrgente, setDadoUrgente] = useState(false);
  const [attivitaTick, setAttivitaTick] = useState(0);
  const dadoWiggle = useRef(new Animated.Value(0)).current;
  // Ascolto conversazione del dado: SOLO dopo consenso esplicito di
  // tutti, spia rossa sempre visibile, spegnimento immediato,
  // nessuna registrazione e nessuna parola salvata (mai in
  // AsyncStorage). Commenta solo ogni tanto, con calma.
  const [ascoltoAttivo, setAscoltoAttivo] = useState(false);
  const [ascoltoStato, setAscoltoStato] = useState('');
  const ascoltoVuoleRef = useRef(false);
  const ascoltoParlaRef = useRef(false);
  const ascoltoUltimoCommentoRef = useRef(0);
  const ascoltoUltimaFraseRef = useRef('');
  const ascoltoRestartRef = useRef<any>(null);
  const ascoltoGiriRef = useRef(0);
  const rifiutiRef = useRef<Record<string, number>>({});
  const [secretKnowerId, setSecretKnowerId] = useState('');
  const [secretGuesserId, setSecretGuesserId] = useState('');
  const [secretObbligo, setSecretObbligo] = useState('');
  const [secretOptions, setSecretOptions] = useState<string[]>([]);
  const [secretShown, setSecretShown] = useState(false);
  const [secretRevealed, setSecretRevealed] = useState(false);
  const [secretResult, setSecretResult] = useState('');
  const [secretScore, setSecretScore] = useState<Record<string, number>>({});
  const [vergognaId, setVergognaId] = useState('');
  const [vergognaCorona, setVergognaCorona] = useState('👑');
  const [vergognaTitolo, setVergognaTitolo] = useState('');
  const [vergognaSpinning, setVergognaSpinning] = useState(false);
  const [serataAutoId, setSerataAutoId] = useState('');
  // Gruppo mascotte: mascotte scelta, verità estrema, famiglie,
  // obbligo del giorno mondiale, modalità senza telefono.
  const [mascotId, setMascotId] = useState('pegnino');
  // Dado vivo: voce a scelta, domande al dado, storia della serata,
  // dado geloso (notifiche locali comiche se non giocate da un po').
  const [voceDadoId, setVoceDadoId] = useState('uomo');
  const [domandaDado, setDomandaDado] = useState('');
  const [rispostaDado, setRispostaDado] = useState('');
  const [storiaSerata, setStoriaSerata] = useState('');
  const [dadoGelosoAttivo, setDadoGelosoAttivo] = useState(true);
  // IA vera del dado (Gemini gratis tramite Supabase): interruttore
  // SÌ/NO in Impostazioni. Nell'app stanno SOLO indirizzo Supabase e
  // chiave pubblica, nascosti nell'area creatore; la chiave Gemini
  // resta solo come secret sul server, mai nell'app. Se IA spenta,
  // non collegata o offline: frasi comiche locali come prima.
  const [iaDadoAttiva, setIaDadoAttiva] = useState(true);
  const [iaSupabaseUrl, setIaSupabaseUrl] = useState('https://mnzwheopexotmpjlwnme.supabase.co');
  const [iaChiavePubblica, setIaChiavePubblica] = useState('');
  const [iaStato, setIaStato] = useState('');
  const [iaInCorso, setIaInCorso] = useState(false);
  // 0.4.3: commenti IA partita + frequenza, salvati sul telefono.
  const [commentiIaAttivi, setCommentiIaAttivi] = useState(true);
  const [frequenzaCommenti, setFrequenzaCommenti] = useState<FrequenzaCommenti>('normale');
  const ultimoCommentoIaRef = useRef(0);
  const commentoIaTokenRef = useRef(0);
  const ultimoAnnuncioEventoRef = useRef(0);
  const [creatoreCodice, setCreatoreCodice] = useState('');
  const [creatoreAperto, setCreatoreAperto] = useState(false);
  // 0.4.4 controllo remoto + telemetria anonima.
  const [configRemota, setConfigRemota] = useState<ConfigRemota>(CONFIG_DEFAULT);
  const [configBozza, setConfigBozza] = useState<ConfigRemota>(CONFIG_DEFAULT);
  const [configStato, setConfigStato] = useState('Config locale: valori base. Mai scaricata dal server.');
  const [configInCorso, setConfigInCorso] = useState(false);
  const [configUltimoFetch, setConfigUltimoFetch] = useState(0);
  const [annuncioVistoVersione, setAnnuncioVistoVersione] = useState(-1);
  const [configSql, setConfigSql] = useState('');
  const configFetchFattoRef = useRef(false);
  const [telemetriaConsenso, setTelemetriaConsenso] = useState(false);
  const [telemetriaEndpoint, setTelemetriaEndpoint] = useState('');
  const [erroriLocali, setErroriLocali] = useState<ErroreLocale[]>([]);
  const [codaTelemetria, setCodaTelemetria] = useState<EventoTelemetria[]>([]);
  const [telemetriaStato, setTelemetriaStato] = useState('Spenta: nessun invio. Accendila solo col consenso.');
  const telemetriaConsensoRef = useRef(false);
  const [ultimaAttivitaDado, setUltimaAttivitaDado] = useState(0);
  const domandaVuoleRef = useRef(false);
  const ultimaAttivitaRef = useRef(Date.now());
  const gelosoAvvisatoRef = useRef(0);
  const [mascotMsg, setMascotMsg] = useState(FRASI_MASCOTTE[0]);
  const [mascotFace, setMascotFace] = useState('😂');
  const [extremeLevelId, setExtremeLevelId] = useState('leggero');
  const [extremeText, setExtremeText] = useState('');
  const [extremeKind, setExtremeKind] = useState<'verita' | 'obbligo' | ''>('');
  const [worldDone, setWorldDone] = useState<Record<string, string>>({});
  const [noPhoneTurn, setNoPhoneTurn] = useState(0);
  const [noPhoneText, setNoPhoneText] = useState('');
  const [noPhoneStarted, setNoPhoneStarted] = useState(false);
  // Gruppo coppia/premi: coppia, ruota premi, 1 contro 1, compleanno, bambini.
  const [coupleAId, setCoupleAId] = useState('');
  const [coupleBId, setCoupleBId] = useState('');
  const [coupleText, setCoupleText] = useState('');
  const [coupleKind, setCoupleKind] = useState<'verita' | 'obbligo' | ''>('');
  const [wheelReward, setWheelReward] = useState<WheelRewardState>(RUOTA_PREMI_VUOTA);
  const [wheelPrizeSpinning, setWheelPrizeSpinning] = useState(false);
  const [wheelPrizeMsg, setWheelPrizeMsg] = useState('');
  const [duelAId, setDuelAId] = useState('');
  const [duelBId, setDuelBId] = useState('');
  const [duelScore, setDuelScore] = useState<[number, number]>([0, 0]);
  const [duelText, setDuelText] = useState('');
  const [duelWinner, setDuelWinner] = useState('');
  const [birthdayId, setBirthdayId] = useState('');
  const [birthdayText, setBirthdayText] = useState('');
  const [kidsMode, setKidsMode] = useState(false);
  const [kidsText, setKidsText] = useState('');
  const [kidsKind, setKidsKind] = useState<'verita' | 'obbligo' | ''>('');
  // Bar/pub tavolo contro tavolo, viaggio a voce di gruppo.
  const [barNameA, setBarNameA] = useState('Tavolo 1');
  const [barNameB, setBarNameB] = useState('Tavolo 2');
  const [barScore, setBarScore] = useState<[number, number]>([0, 0]);
  const [barText, setBarText] = useState('');
  const [barWinner, setBarWinner] = useState('');
  const [travelTurn, setTravelTurn] = useState(0);
  const [travelText, setTravelText] = useState('');
  const [travelScore, setTravelScore] = useState<Record<string, number>>({});
  // Campi giorno/mese/anno della data di nascita nel Profilo: si
  // salvano solo col bottone, così una data a metà non rovina quella vera.
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const mascotBounce = useRef(new Animated.Value(0)).current;
  // Video obbligo TikTok SEMPRE A SCELTA: consenso prima di registrare
  // e prima di condividere, mai obbligatorio per giocare/pagare pegno.
  const cameraRef = useRef<CameraView | null>(null);
  const [cameraPerm, requestCameraPerm] = useCameraPermissions();
  const [micPerm, requestMicPerm] = useMicrophonePermissions();
  const [cameraFacing, setCameraFacing] = useState<'front' | 'back'>('front');
  const [videoRecording, setVideoRecording] = useState(false);
  const [videoUri, setVideoUri] = useState('');
  const [videoMsg, setVideoMsg] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const raw = (await AsyncStorage.getItem(STORAGE_KEY)) || (await AsyncStorage.getItem('paga-pegno-stato-v1'));
        if (raw) {
          const data = JSON.parse(raw);
          if (!data || typeof data !== 'object') throw new Error('stato non valido');
          if (Array.isArray(data.players) && data.players.length > 0) {
            const idVisti = new Set<string>();
            const puliti = data.players
              .filter((p: any) => p && typeof p === 'object')
              .map((p: any, i: number) => {
              const base = { ...nuovoGiocatore(
                typeof p.name === 'string' && p.name.trim() ? p.name : 'Giocatore', i), ...p };
              // Campi base sempre validi anche con salvataggi vecchi o
              // rovinati: id unico, nome/testi stringhe, contatori
              // numeri interi >= 0 e shot mai sopra il massimo.
              base.id = typeof p.id === 'string' && p.id && !idVisti.has(p.id)
                ? p.id : `g${i}-${Math.random().toString(36).slice(2, 9)}`;
              idVisti.add(base.id);
              base.name = (typeof p.name === 'string' && p.name.trim()
                ? p.name : 'Giocatore').slice(0, 40);
              base.drinks = p.drinks === true;
              base.allergies = typeof p.allergies === 'string'
                ? p.allergies.slice(0, 120) : '';
              const contatore = (v: any) => (typeof v === 'number'
                && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
              base.shots = Math.min(MAX_SHOT, contatore(p.shots));
              base.water = contatore(p.water);
              base.wins = contatore(p.wins);
              base.obblighiFatti = contatore(p.obblighiFatti);
              // Profilo: foto solo se piccola e vera immagine, bio corta.
              base.photo = typeof p.photo === 'string'
                && p.photo.startsWith('data:image/')
                && p.photo.length <= FOTO_MAX_CARATTERI ? p.photo : '';
              base.avatarEmoji = typeof p.avatarEmoji === 'string' && p.avatarEmoji
                ? p.avatarEmoji : AVATAR_EMOJI[i % AVATAR_EMOJI.length];
              base.avatarColor = typeof p.avatarColor === 'string' && p.avatarColor
                ? p.avatarColor : AVATAR_COLORI[i % AVATAR_COLORI.length];
              base.bio = typeof p.bio === 'string' ? p.bio.slice(0, BIO_MAX) : '';
              base.language = LINGUE.some((l) => l.code === p.language) ? p.language : 'it';
              base.city = typeof p.city === 'string' ? p.city.trim().slice(0, 40) : '';
              base.locale = typeof p.locale === 'string' ? p.locale.trim().slice(0, 40) : '';
              base.family = typeof p.family === 'string' ? p.family.trim().slice(0, 40) : '';
              // Profilo completo: vecchi salvataggi senza questi campi
              // partono vuoti/facoltativi, data privata e nascosta.
              base.country = typeof p.country === 'string' ? p.country.trim().slice(0, 50) : '';
              base.sex = ['uomo', 'donna', 'altro', 'non-dirlo'].includes(p.sex) ? p.sex : '';
              base.birthDate = pulisciDataNascita(p.birthDate);
              base.showBirthDate = base.birthDate !== '' && p.showBirthDate === true;
              // Vecchi salvataggi senza stagione: si parte dai conteggi già fatti.
              base.stagioneVittorie = typeof p.stagioneVittorie === 'number'
                ? contatore(p.stagioneVittorie) : base.wins;
              base.stagioneObblighi = typeof p.stagioneObblighi === 'number'
                ? contatore(p.stagioneObblighi) : base.obblighiFatti;
              base.stagioneAcqua = typeof p.stagioneAcqua === 'number'
                ? contatore(p.stagioneAcqua) : base.water;
              base.stagioneTornei = contatore(p.stagioneTornei);
              base.stagionePuntiExtra = contatore(p.stagionePuntiExtra);
              // Moderazione chat: avvisi 0-3 salvati, ban al terzo.
              base.chatWarnings = Math.min(3, contatore(p.chatWarnings));
              base.chatBanned = p.chatBanned === true || base.chatWarnings >= 3;
              base.chatBlocked = p.chatBlocked === true;
              base.chatReports = typeof p.chatReports === 'number' && p.chatReports >= 0
                ? Math.floor(p.chatReports) : 0;
              return base;
            });
            if (puliti.length > 0) {
              setPlayers(puliti);
              setSelectedId(puliti[0].id);
              setChatAuthorId(puliti[0].id);
            }
          }
          if (data.alcolProvaCreatore === true) setAlcolProvaCreatore(true);
          // Vecchi salvataggi con alcol acceso: resta spento finché
          // non c'è sblocco a pagamento (o prova creatore) + conferma 18+.
          setAlcoholMode(false);
          if (Array.isArray(data.friends)) {
            setFriends(data.friends
              .filter((f: any) => f && typeof f.name === 'string' && f.name.trim())
              .map((f: any) => ({
                id: typeof f.id === 'string' ? f.id : `f${Math.random().toString(36).slice(2, 8)}`,
                name: f.name.slice(0, 40),
                language: LINGUE.some((l) => l.code === f.language) ? f.language : 'it',
                addedAt: typeof f.addedAt === 'number' ? f.addedAt : 0,
              })).slice(0, 100));
          }
          if (Array.isArray(data.notifications)) {
            setNotifications(data.notifications
              .filter((n: any) => n && typeof n.title === 'string' && typeof n.text === 'string')
              .map((n: any) => ({
                id: typeof n.id === 'string' ? n.id : `n${Math.random().toString(36).slice(2, 8)}`,
                title: n.title.slice(0, 80), text: n.text.slice(0, 200),
                time: typeof n.time === 'number' ? n.time : 0,
                read: n.read === true,
                kind: ['sfida', 'torneo', 'invito', 'info'].includes(n.kind) ? n.kind : 'info',
              })).slice(0, 50));
          }
          if (TEMI.some((t) => t.id === data.themeId)) setThemeId(data.themeId);
          if (Array.isArray(data.teams)) {
            setTeams(data.teams
              .filter((t: any) => t && typeof t.name === 'string')
              .map((t: any, i: number) => ({
                id: typeof t.id === 'string' ? t.id : `team${i}`,
                name: t.name.slice(0, 30),
                emoji: typeof t.emoji === 'string' && t.emoji ? t.emoji : COLORI_SQUADRE[i % 4][0],
                color: typeof t.color === 'string' && t.color ? t.color : COLORI_SQUADRE[i % 4][2],
                playerIds: Array.isArray(t.playerIds) ? t.playerIds.filter((x: any) => typeof x === 'string') : [],
                points: typeof t.points === 'number' ? t.points : 0,
                wins: typeof t.wins === 'number' ? t.wins : 0,
              })).slice(0, 4));
          }
          if (Array.isArray(data.customObblighi)) {
            setCustomObblighi(data.customObblighi
              .filter((o: any) => o && typeof o.text === 'string' && o.text.trim()
                && !testoObbligoVietato(o.text))
              .map((o: any) => ({
                id: typeof o.id === 'string' ? o.id : `o${Math.random().toString(36).slice(2, 8)}`,
                text: o.text.slice(0, 120),
                authorId: typeof o.authorId === 'string' ? o.authorId : '',
                authorName: typeof o.authorName === 'string' ? o.authorName.slice(0, 40) : 'Giocatore',
                createdAt: typeof o.createdAt === 'number' ? o.createdAt : 0,
              })).slice(0, 50));
          }
          {
            const mazziPuliti = pulisciMazzi(data.mazziPersonalizzati);
            setMazziPersonalizzati(mazziPuliti);
            if (Array.isArray(data.cartePersonalizzate)) {
              setCartePersonalizzate(pulisciCarte(data.cartePersonalizzate, mazziPuliti));
            } else if (Array.isArray(data.customObblighi)) {
              // Migrazione: vecchi obblighi vostri -> carte del mazzo Obblighi.
              const mazzoObblighi = mazziPuliti.find((m) => m.categoria === 'obblighi') || mazziPuliti[0];
              setCartePersonalizzate(pulisciCarte(data.customObblighi.map((o: any) => ({
                ...o, mazzoId: mazzoObblighi?.id, categoria: 'obblighi', tipo: 'obbligo',
              })), mazziPuliti));
            }
            if (CATEGORIE_MAZZI.some((c) => c.id === data.mazzoTab)) setMazzoTab(data.mazzoTab);
            if (mazziPuliti.some((m) => m.id === data.mazzoSelezionatoId)) {
              setMazzoSelezionatoId(data.mazzoSelezionatoId);
            }
          }
          if (data.dailyDone && typeof data.dailyDone === 'object') {
            const pulitoDaily: Record<string, DailyRecord> = {};
            Object.entries(data.dailyDone).forEach(([id, r]: [string, any]) => {
              if (r && typeof r.lastDay === 'string') {
                pulitoDaily[id] = {
                  lastDay: r.lastDay,
                  streak: typeof r.streak === 'number' ? r.streak : 0,
                  total: typeof r.total === 'number' ? r.total : 0,
                  bestStreak: typeof r.bestStreak === 'number' ? r.bestStreak : (typeof r.streak === 'number' ? r.streak : 0),
                  history: Array.isArray(r.history) ? r.history
                    .filter((h: any) => h && typeof h.giorno === 'string')
                    .map((h: any) => ({ giorno: h.giorno, evento: String(h.evento || '').slice(0, 60) }))
                    .slice(-30) : [],
                };
              }
            });
            setDailyDone(pulitoDaily);
          }
          if (data.statistichePersonali) {
            setStatistichePersonali(pulisciStatistiche(data.statistichePersonali));
          }
          if (data.account && typeof data.account === 'object') {
            const a = data.account;
            setAccount({
              provider: ['facebook', 'instagram', 'tiktok', 'email'].includes(a.provider) ? a.provider : '',
              email: typeof a.email === 'string' ? a.email.slice(0, 120) : '',
              name: typeof a.name === 'string' ? a.name.slice(0, 40) : '',
              bio: typeof a.bio === 'string' ? a.bio.slice(0, BIO_MAX) : '',
              language: LINGUE.some((l) => l.code === a.language) ? a.language : 'it',
              savedAt: typeof a.savedAt === 'number' ? a.savedAt : 0,
            });
          }
          if (LINGUE.some((l) => l.code === data.appLanguage)) setAppLanguage(data.appLanguage);
          if (Array.isArray(data.chatMessages)) {
            // Vecchi messaggi ripuliti col filtro massimo al caricamento.
            setChatMessages(
              data.chatMessages
                .filter((m: any) => m && typeof m.text === 'string' && typeof m.playerName === 'string')
                .map((m: any) => ({ ...m, text: analizzaTestoChat(m.text, 'massimo').censurato }))
                .slice(-100),
            );
          }
          if (data.chatFilterLevel === 'forte' || data.chatFilterLevel === 'normale') {
            setChatFilterLevel(data.chatFilterLevel);
          }
          if (typeof data.tutorialDone === 'boolean') setTutorialDone(data.tutorialDone);
          if (['auto', 'giorno', 'notte'].includes(data.nightMode)) setNightMode(data.nightMode);
          if (data.altoContrasto === true) setAltoContrasto(true);
          if (data.bloccoBiometrico === true) setBloccoBiometrico(true);
          if (typeof data.soundsOn === 'boolean') setSoundsOn(data.soundsOn);
          if (Array.isArray(data.favoriteGames)) {
            setFavoriteGames(data.favoriteGames.filter((x: any) => CATALOGO_GIOCHI.some((g) => g.id === x)).slice(0, 60));
          }
          if (Array.isArray(data.weeklyEntrants)) {
            setWeeklyEntrants(data.weeklyEntrants.filter((x: any) => typeof x === 'string'));
          }
          if (LINGUE.some((l) => l.code === data.weeklyLanguage)) setWeeklyLanguage(data.weeklyLanguage);
          if (Array.isArray(data.weeklyChampions)) {
            setWeeklyChampions(
              data.weeklyChampions
                .filter((c: any) => c && typeof c.weekKey === 'string' && typeof c.championName === 'string')
                .map((c: any) => ({
                  weekKey: c.weekKey,
                  weekStart: typeof c.weekStart === 'number' ? c.weekStart : 0,
                  weekEnd: typeof c.weekEnd === 'number' ? c.weekEnd : 0,
                  championId: typeof c.championId === 'string' ? c.championId : '',
                  championName: c.championName.slice(0, 40),
                  language: LINGUE.some((l) => l.code === c.language) ? c.language : 'it',
                  pointsAwarded: typeof c.pointsAwarded === 'number' ? c.pointsAwarded : PUNTI.torneoSettimanale,
                  decidedAt: typeof c.decidedAt === 'number' ? c.decidedAt : 0,
                  premiumDaysAwarded: typeof c.premiumDaysAwarded === 'number' ? c.premiumDaysAwarded : 0,
                  premiumRewardUntil: typeof c.premiumRewardUntil === 'number' ? c.premiumRewardUntil : 0,
                }))
                .sort((a: WeeklyChampion, b: WeeklyChampion) => b.weekStart - a.weekStart)
                .slice(0, 52),
            );
          }
          if (typeof data.voceComicaAttiva === 'boolean') setVoceComicaAttiva(data.voceComicaAttiva);
          if (typeof data.dadoParlanteAttivo === 'boolean') setDadoParlanteAttivo(data.dadoParlanteAttivo);
          if (data.secretScore && typeof data.secretScore === 'object') {
            const pulitoSegreto: Record<string, number> = {};
            Object.entries(data.secretScore).forEach(([id, v]: [string, any]) => {
              if (typeof v === 'number' && v >= 0) pulitoSegreto[id] = Math.floor(v);
            });
            setSecretScore(pulitoSegreto);
          }
          if (SERATE_AUTO.some((x) => x.id === data.serataAutoId)) setSerataAutoId(data.serataAutoId);
          if (MASCOTTE.some((m) => m.id === data.mascotId)) setMascotId(data.mascotId);
          if (VOCI_DADO.some((v) => v.id === data.voceDadoId)) {
            setVoceDadoId(data.voceDadoId);
            voceDadoSceltaId = data.voceDadoId;
          }
          if (typeof data.dadoGelosoAttivo === 'boolean') setDadoGelosoAttivo(data.dadoGelosoAttivo);
          if (typeof data.iaDadoAttiva === 'boolean') setIaDadoAttiva(data.iaDadoAttiva);
          if (typeof data.codiceReferral === 'string' && /^PEGNO-[A-Z0-9]{4,12}$/.test(data.codiceReferral)) setCodiceReferral(data.codiceReferral);
          if (typeof data.invitiCondivisi === 'number') setInvitiCondivisi(Math.max(0, Math.floor(data.invitiCondivisi) || 0));
          if (Array.isArray(data.giocatoriPortati)) setGiocatoriPortati(
            data.giocatoriPortati.filter((x: any) => typeof x === 'string').map((x: string) => x.slice(0, 40)).slice(0, 100));
          if (typeof data.condivisioniFatte === 'number') setCondivisioniFatte(Math.max(0, Math.floor(data.condivisioniFatte) || 0));
          if (typeof data.commentiIaAttivi === 'boolean') setCommentiIaAttivi(data.commentiIaAttivi);
          if (['rara', 'normale', 'spesso'].includes(data.frequenzaCommenti)) setFrequenzaCommenti(data.frequenzaCommenti);
          if (typeof data.iaSupabaseUrl === 'string' && data.iaSupabaseUrl.trim()) setIaSupabaseUrl(data.iaSupabaseUrl.trim().slice(0, 200));
          if (typeof data.iaChiavePubblica === 'string'
            && !data.iaChiavePubblica.trim().startsWith('sb_secret')) {
            setIaChiavePubblica(data.iaChiavePubblica.trim().slice(0, 300));
          }
          if (typeof data.ultimaAttivitaDado === 'number') setUltimaAttivitaDado(data.ultimaAttivitaDado);
          if (data.worldDone && typeof data.worldDone === 'object') {
            const pulitoMondo: Record<string, string> = {};
            Object.entries(data.worldDone).forEach(([id, giorno]: [string, any]) => {
              if (typeof giorno === 'string') pulitoMondo[id] = giorno;
            });
            setWorldDone(pulitoMondo);
          }
          if (data.wheelReward && typeof data.wheelReward === 'object') {
            const w = data.wheelReward;
            setWheelReward({
              lastDay: typeof w.lastDay === 'string' ? w.lastDay : '',
              prizeId: typeof w.prizeId === 'string' ? w.prizeId : '',
              prizeName: typeof w.prizeName === 'string' ? w.prizeName.slice(0, 80) : '',
              playerName: typeof w.playerName === 'string' ? w.playerName.slice(0, 40) : '',
              tempDiceId: STILI_DADI.some((d) => d.id === w.tempDiceId) ? w.tempDiceId : '',
              tempDiceUntil: typeof w.tempDiceUntil === 'number' ? w.tempDiceUntil : 0,
              tempBgId: SFONDI_APP.some((d) => d.id === w.tempBgId) ? w.tempBgId : '',
              tempBgUntil: typeof w.tempBgUntil === 'number' ? w.tempBgUntil : 0,
              spins: typeof w.spins === 'number' && w.spins >= 0 ? Math.floor(w.spins) : 0,
            });
          }
          if (typeof data.birthdayId === 'string') setBirthdayId(data.birthdayId);
          if (data.kidsMode === true) {
            // Modalità bambini e famiglia: zero alcol, sempre.
            setKidsMode(true);
            setAlcoholMode(false);
          }
          if (typeof data.barNameA === 'string' && data.barNameA.trim()) setBarNameA(data.barNameA.slice(0, 30));
          if (typeof data.barNameB === 'string' && data.barNameB.trim()) setBarNameB(data.barNameB.slice(0, 30));
          if (Array.isArray(data.barScore) && data.barScore.length === 2) {
            setBarScore([Math.max(0, Math.floor(data.barScore[0]) || 0), Math.max(0, Math.floor(data.barScore[1]) || 0)]);
          }
          // brainDone dei vecchi salvataggi: ignorato, nessun crash.
          if (typeof data.premiumRewardUntil === 'number' && data.premiumRewardUntil > 0) {
            setPremiumRewardUntil(data.premiumRewardUntil);
          }
          if (STILI_DADI.some((d) => d.id === data.diceStyleId)) setDiceStyleId(data.diceStyleId);
          if (SFONDI_APP.some((d) => d.id === data.backgroundId)) setBackgroundId(data.backgroundId);
          if (data.livelliCarte && typeof data.livelliCarte === 'object') {
            const pulitiLivelli: Record<string, number> = {};
            Object.entries(data.livelliCarte).forEach(([chiave, v]: [string, any]) => {
              const valida = STILI_DADI.some((d) => chiave === `dado:${d.id}`)
                || SFONDI_APP.some((d) => chiave === `sfondo:${d.id}`);
              if (valida && typeof v === 'number' && v >= 1) {
                pulitiLivelli[chiave] = Math.min(LIVELLO_CARTA_MAX, Math.floor(v));
              }
            });
            setLivelliCarte(pulitiLivelli);
          }
          if (typeof data.puntiSpesiCarte === 'number' && data.puntiSpesiCarte >= 0) {
            setPuntiSpesiCarte(Math.floor(data.puntiSpesiCarte));
          }
          if (typeof data.premiumTrialStart === 'number' && data.premiumTrialStart > 0) {
            setPremiumTrialStart(data.premiumTrialStart);
          } else if (data.premiumAnteprima === true) {
            // Vecchia anteprima accesa: da ora conta come prova di 3 giorni.
            setPremiumTrialStart(Date.now());
          }
          // 0.4.1: riprendi partita esatta e impostazioni rete/sicurezza.
          if (data.filtroHome === 'family' || data.filtroHome === 'serata') setFiltroHome(data.filtroHome);
          if (data.partita && typeof data.partita === 'object') {
            const rec = (v: any) => {
              const out: Record<string, number> = {};
              if (v && typeof v === 'object') Object.entries(v).forEach(([k, n]: [string, any]) => {
                if (typeof n === 'number' && Number.isFinite(n)) out[k] = Math.max(0, Math.floor(n));
              });
              return out;
            };
            setPartita({
              giocoId: CATALOGO_GIOCHI.some((g) => g.id === data.partita.giocoId) ? data.partita.giocoId : 'ruota',
              round: Math.min(20, Math.max(1, Math.floor(data.partita.round) || 1)),
              turnoIdx: Math.max(0, Math.floor(data.partita.turnoIdx) || 0),
              azioniRound: Math.max(0, Math.floor(data.partita.azioniRound) || 0),
              punti: rec(data.partita.punti), strisce: rec(data.partita.strisce),
              strisceMax: rec(data.partita.strisceMax),
              bonusUsati: data.partita.bonusUsati && typeof data.partita.bonusUsati === 'object'
                ? data.partita.bonusUsati : {},
              premiata: data.partita.premiata === true,
            });
          }
          if (data.configRemota) {
            const cfg = pulisciConfigRemota(data.configRemota);
            setConfigRemota(cfg); setConfigBozza(cfg);
            setConfigStato(`Cache offline: config v${cfg.version} salvata sul telefono.`);
          }
          if (typeof data.configUltimoFetch === 'number') setConfigUltimoFetch(data.configUltimoFetch);
          if (typeof data.annuncioVistoVersione === 'number') setAnnuncioVistoVersione(data.annuncioVistoVersione);
          if (typeof data.telemetriaConsenso === 'boolean') setTelemetriaConsenso(data.telemetriaConsenso);
          if (typeof data.telemetriaEndpoint === 'string') setTelemetriaEndpoint(data.telemetriaEndpoint.slice(0, 300));
          if (Array.isArray(data.erroriLocali)) setErroriLocali(data.erroriLocali
            .filter((x: any) => x && typeof x.messaggio === 'string')
            .map((x: any) => ({ id: String(x.id || Math.random()),
              messaggio: pulisciTestoErrore(x.messaggio), time: Number(x.time) || 0 })).slice(0, 20));
          if (Array.isArray(data.codaTelemetria)) setCodaTelemetria(data.codaTelemetria
            .filter((x: any) => x && typeof x.tipo === 'string')
            .map((x: any) => ({ id: String(x.id || Math.random()), tipo: x.tipo.slice(0, 40),
              dettaglio: String(x.dettaglio || '').slice(0, 60), time: Number(x.time) || 0 })).slice(-100));
          if (typeof data.sorpreseAttive === 'boolean') setSorpreseAttive(data.sorpreseAttive);
          if (['rara', 'normale', 'spesso'].includes(data.frequenzaSorprese)) setFrequenzaSorprese(data.frequenzaSorprese);
          if (typeof data.offlineMode === 'boolean') setOfflineMode(data.offlineMode);
          if (Array.isArray(data.codaSync)) setCodaSync(data.codaSync
            .filter((a: any) => a && typeof a.tipo === 'string')
            .map((a: any) => ({ id: String(a.id || Math.random()), tipo: a.tipo.slice(0, 40),
              dettaglio: String(a.dettaglio || '').slice(0, 120), time: Number(a.time) || 0 })).slice(-100));
          if (typeof data.realtimeAttivo === 'boolean') setRealtimeAttivo(data.realtimeAttivo);
          if (typeof data.cloudAttivo === 'boolean') setCloudAttivo(data.cloudAttivo);
          if (Array.isArray(data.segnalazioni)) setSegnalazioni(data.segnalazioni
            .filter((x: any) => x && typeof x.nome === 'string')
            .map((x: any) => ({ id: String(x.id || Math.random()), tipo: String(x.tipo || 'segnalazione').slice(0, 40),
              nome: x.nome.slice(0, 40), testo: String(x.testo || '').slice(0, 160),
              time: Number(x.time) || 0, stato: String(x.stato || 'in attesa').slice(0, 40) })).slice(-50));
          if (data.analytics && typeof data.analytics === 'object') {
            const modalita: Record<string, number> = {};
            if (data.analytics.modalita && typeof data.analytics.modalita === 'object') {
              Object.entries(data.analytics.modalita).forEach(([k, n]: [string, any]) => {
                if (typeof n === 'number' && CATALOGO_GIOCHI.some((g) => g.id === k)) modalita[k] = Math.max(0, Math.floor(n));
              });
            }
            setAnalytics({ modalita,
              eventi: Math.max(0, Math.floor(data.analytics.eventi) || 0),
              bug: Math.max(0, Math.floor(data.analytics.bug) || 0),
              sorprese: Math.max(0, Math.floor(data.analytics.sorprese) || 0),
              segnalazioni: Math.max(0, Math.floor(data.analytics.segnalazioni) || 0) });
          }
        }
      } catch (e) {
        // Salvataggio illeggibile: conservane una copia di backup
        // prima che il salvataggio automatico lo sovrascriva.
        try {
          const grezzo = await AsyncStorage.getItem(STORAGE_KEY);
          if (grezzo) await AsyncStorage.setItem(`${STORAGE_KEY}-backup`, grezzo);
        } catch (e2) {}
      } finally {
        try {
          const chiaveSicura = await SecureStore.getItemAsync('paga-pegno-ia-chiave');
          if (chiaveSicura && !chiaveSicura.startsWith('sb_secret')) setIaChiavePubblica(chiaveSicura.slice(0, 300));
          const emailSicura = await SecureStore.getItemAsync('paga-pegno-account-email');
          if (emailSicura) setAccount((a) => ({ ...a, email: emailSicura.slice(0, 120) }));
        } catch {}
        setStorageReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    // Salvataggio raggruppato: scrivere tutto (foto comprese) a ogni
    // tasto rallenta il telefono; si salva 700 ms dopo l'ultima
    // modifica e si salta la scrittura se il contenuto è identico.
    const timerSalvataggio = setTimeout(() => {
    const contenuto = JSON.stringify({ players, alcoholMode, premiumTrialStart, premiumRewardUntil, diceStyleId, backgroundId, livelliCarte, puntiSpesiCarte, chatMessages, appLanguage, account: { ...account, email: '' }, altoContrasto, bloccoBiometrico, weeklyEntrants, weeklyLanguage, weeklyChampions, friends, notifications, themeId, teams, customObblighi, mazziPersonalizzati, cartePersonalizzate, mazzoTab, mazzoSelezionatoId, dailyDone, statistichePersonali, voceComicaAttiva, dadoParlanteAttivo, secretScore, serataAutoId, mascotId, worldDone, wheelReward, birthdayId, kidsMode, chatFilterLevel, tutorialDone, nightMode, soundsOn, favoriteGames, barNameA, barNameB, barScore, alcolProvaCreatore, voceDadoId, dadoGelosoAttivo, ultimaAttivitaDado, iaDadoAttiva, commentiIaAttivi, frequenzaCommenti, codiceReferral, invitiCondivisi, giocatoriPortati, condivisioniFatte, iaSupabaseUrl, filtroHome, partita, sorpreseAttive, frequenzaSorprese, offlineMode, codaSync, realtimeAttivo, cloudAttivo, segnalazioni, analytics, configRemota, configUltimoFetch, annuncioVistoVersione, telemetriaConsenso, telemetriaEndpoint, erroriLocali, codaTelemetria });
    if (contenuto !== ultimoSalvataggioRef.current) {
      ultimoSalvataggioRef.current = contenuto;
      AsyncStorage.setItem(STORAGE_KEY, contenuto).catch(() => {
        ultimoSalvataggioRef.current = '';
      });
    }
    }, 700);
    return () => clearTimeout(timerSalvataggio);
  }, [players, alcoholMode, premiumTrialStart, premiumRewardUntil, diceStyleId, backgroundId, livelliCarte, puntiSpesiCarte, chatMessages, appLanguage, account, altoContrasto, bloccoBiometrico, weeklyEntrants, weeklyLanguage, weeklyChampions, friends, notifications, themeId, teams, customObblighi, mazziPersonalizzati, cartePersonalizzate, mazzoTab, mazzoSelezionatoId, dailyDone, statistichePersonali, voceComicaAttiva, dadoParlanteAttivo, secretScore, serataAutoId, mascotId, worldDone, wheelReward, birthdayId, kidsMode, chatFilterLevel, tutorialDone, nightMode, soundsOn, favoriteGames, barNameA, barNameB, barScore, alcolProvaCreatore, voceDadoId, dadoGelosoAttivo, ultimaAttivitaDado, iaDadoAttiva, commentiIaAttivi, frequenzaCommenti, codiceReferral, invitiCondivisi, giocatoriPortati, condivisioniFatte, iaSupabaseUrl, filtroHome, partita, sorpreseAttive, frequenzaSorprese, offlineMode, codaSync, realtimeAttivo, cloudAttivo, segnalazioni, analytics, configRemota, configUltimoFetch, annuncioVistoVersione, telemetriaConsenso, telemetriaEndpoint, erroriLocali, codaTelemetria, storageReady]);

  // Dati sensibili piccoli fuori da AsyncStorage: SecureStore
  // (Keychain/Keystore del telefono). Progressi gioco restano locali.
  useEffect(() => {
    if (!storageReady) return;
    const t = setTimeout(() => {
      SecureStore.setItemAsync('paga-pegno-ia-chiave', iaChiavePubblica.trim().slice(0, 300)).catch(() => {});
      SecureStore.setItemAsync('paga-pegno-account-email', account.email.trim().slice(0, 120)).catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [storageReady, iaChiavePubblica, account.email]);

  // Lettore schermo: stato vero dal telefono + annuncio cambio schermata.
  useEffect(() => {
    let vivo = true;
    AccessibilityInfo.isScreenReaderEnabled().then((v) => { if (vivo) setLettoreSchermo(!!v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setLettoreSchermo);
    return () => { vivo = false; sub.remove(); };
  }, []);
  useEffect(() => {
    if (lettoreSchermo) AccessibilityInfo.announceForAccessibility(TITOLI_SCHERMATA[screen]);
  }, [screen, lettoreSchermo]);

  async function sbloccaApp() {
    if (!bloccoBiometrico) { setAppBloccata(false); return; }
    try {
      const esito = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Sblocca Paga Pegno!', cancelLabel: 'Annulla',
        fallbackLabel: 'Usa codice telefono', disableDeviceFallback: false,
      });
      if (esito.success) { setAppBloccata(false); setSicurezzaStato('✅ Sbloccata con biometria/codice telefono.'); }
      else setSicurezzaStato('🔒 Non sbloccata: riprova.');
    } catch { setSicurezzaStato('🔒 Biometria non disponibile su questo telefono.'); }
  }
  useEffect(() => {
    if (!storageReady) return;
    if (!bloccoBiometrico) setAppBloccata(false);
  }, [storageReady, bloccoBiometrico]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (stato) => {
      if (stato !== 'active' && bloccoBiometrico) setAppBloccata(true);
    });
    return () => sub.remove();
  }, [bloccoBiometrico]);
  async function cambiaBloccoBiometrico(v: boolean) {
    if (!v) { setBloccoBiometrico(false); setAppBloccata(false); return; }
    try {
      const hardware = await LocalAuthentication.hasHardwareAsync();
      const iscritta = await LocalAuthentication.isEnrolledAsync();
      if (!hardware || !iscritta) {
        Alert.alert('Biometria non pronta', 'Questo telefono non ha impronta/viso attivo. Accendilo nelle impostazioni del telefono.');
        return;
      }
      const esito = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Conferma per accendere il blocco', cancelLabel: 'Annulla',
        fallbackLabel: 'Usa codice telefono', disableDeviceFallback: false,
      });
      if (esito.success) { setBloccoBiometrico(true); setAppBloccata(false); setSicurezzaStato('✅ Blocco biometrico acceso.'); }
    } catch { Alert.alert('Biometria non disponibile', 'Non riesco ad usarla su questo telefono.'); }
  }

  // Stato Premium: prova gratuita di 3 giorni OPPURE mese gratis vinto
  // dal campione settimanale. In entrambi i casi niente pubblicità e
  // contenuti Premium aperti. Nessun pagamento vero su questo telefono.
  const provaFine = premiumTrialStart ? premiumTrialStart + PROVA_MS : null;
  const provaMsRimasti = provaFine ? provaFine - premiumNow : 0;
  const provaAttiva = !!premiumTrialStart && provaMsRimasti > 0;
  const premioMsRimasti = premiumRewardUntil ? premiumRewardUntil - premiumNow : 0;
  const premioCampioneAttivo = !!premiumRewardUntil && premioMsRimasti > 0;
  const premiumAttivo = provaAttiva || premioCampioneAttivo;
  const provaScaduta = !!premiumTrialStart && !provaAttiva;
  const premiumFine = Math.max(provaAttiva && provaFine ? provaFine : 0,
    premioCampioneAttivo && premiumRewardUntil ? premiumRewardUntil : 0) || null;
  const giorniRimasti = premiumAttivo && premiumFine
    ? Math.max(1, Math.ceil((premiumFine - premiumNow) / (24 * 60 * 60 * 1000)))
    : 0;
  const giorniProvaRimasti = provaAttiva
    ? Math.min(PROVA_GIORNI, Math.ceil(provaMsRimasti / (24 * 60 * 60 * 1000)))
    : 0;
  const giorniPremioRimasti = premioCampioneAttivo
    ? Math.max(1, Math.ceil(premioMsRimasti / (24 * 60 * 60 * 1000)))
    : 0;
  // Dadi/sfondi speciali: sbloccati per chi ha vinto un torneo settimanale
  // (restano suoi su questo telefono) o mentre Premium è attivo. Se non
  // sono più sbloccati si torna allo stile gratis, senza perdere la scelta.
  const campioneSbloccato = weeklyChampions.length > 0;
  const stiliSbloccati = premiumAttivo || campioneSbloccato;
  // Ruota premi giornaliera: dado/sfondo speciale sbloccato per 24 ore.
  const dadoTemporaneoAttivo = !!wheelReward.tempDiceId && wheelReward.tempDiceUntil > premiumNow;
  const sfondoTemporaneoAttivo = !!wheelReward.tempBgId && wheelReward.tempBgUntil > premiumNow;
  const stileDadoScelto = STILI_DADI.find((d) => d.id === diceStyleId) || STILI_DADI[0];
  const stileDado = stileDadoScelto.gratis || stiliSbloccati
    || (dadoTemporaneoAttivo && wheelReward.tempDiceId === stileDadoScelto.id)
    ? stileDadoScelto : STILI_DADI[0];
  const sfondoScelto = SFONDI_APP.find((d) => d.id === backgroundId) || SFONDI_APP[0];
  const sfondoApp = sfondoScelto.gratis || stiliSbloccati
    || (sfondoTemporaneoAttivo && wheelReward.tempBgId === sfondoScelto.id)
    ? sfondoScelto : SFONDI_APP[0];
  // Livello carta applicato davvero: dado più marcato in partita,
  // decorazione sfondo più ricca in alto. Livello 1 = come prima.
  const livelloDadoInUso = Math.min(LIVELLO_CARTA_MAX,
    Math.max(1, livelliCarte[`dado:${stileDado.id}`] || 1));
  const livelloSfondoInUso = Math.min(LIVELLO_CARTA_MAX,
    Math.max(1, livelliCarte[`sfondo:${sfondoApp.id}`] || 1));

  // Modalità notte: automatica dalle 20:00 alle 07:00 (l'ora si
  // aggiorna ogni minuto con premiumNow), oppure sempre giorno/notte.
  const oraAdesso = new Date(premiumNow).getHours();
  const notteAttiva = altoContrasto || nightMode === 'notte'
    || (nightMode === 'auto' && (oraAdesso >= 20 || oraAdesso < 7));

  // Suoni e musichetta senza nuove dipendenze: vibrazione + voce/toni
  // comici in coda dopo gli annunci (niente stop, così non tagliano
  // la voce comica). Interruttore soundsOn salvato sul telefono.
  function suono(tipo: 'ruota' | 'vittoria' | 'pegno' | 'fatto' | 'musica' | 'dadi' | 'sorpresa' | 'striscia' | 'sfida' | 'riepilogo') {
    if (!soundsOn) return;
    const effetti: Record<string, { vibra: number[]; jingle: string; pitch: number }> = {
      ruota: { vibra: [0, 60, 60, 60, 60, 60, 60, 140], jingle: 'Tic tic tic tic… taaa!', pitch: 1.16 },
      vittoria: { vibra: [0, 120, 70, 120, 70, 260], jingle: 'Ta ta ta taaa! Campione!', pitch: 1.14 },
      pegno: { vibra: [0, 200, 90, 200], jingle: 'Oh oh… paga pegno!', pitch: 0.94 },
      fatto: { vibra: [0, 90, 60, 90, 60, 180], jingle: 'Bravo, bravo, bravo!', pitch: 1.12 },
      musica: { vibra: [0, 90, 70, 90, 70, 90, 70, 220], jingle: 'La la la, chi perde paga pegno, la la la!', pitch: 1.1 },
      dadi: { vibra: [0, 50, 50, 50, 50, 110], jingle: 'Toc toc toc!', pitch: 1.16 },
      // Effetti 0.4.3 generati in app: voce del dado + vibrazione,
      // nessuna soundboard esterna e nessuna nuova dipendenza.
      sorpresa: { vibra: [0, 70, 50, 70, 50, 180], jingle: 'Ta daaa! Sorpresa!', pitch: 1.18 },
      striscia: { vibra: [0, 80, 45, 80, 45, 80, 45, 220], jingle: 'Fuoco fuoco fuoco! Che striscia!', pitch: 1.15 },
      sfida: { vibra: [0, 110, 60, 110, 60, 240], jingle: 'Sfida del giorno! Campione!', pitch: 1.13 },
      riepilogo: { vibra: [0, 130, 70, 130, 70, 130, 70, 320], jingle: 'Ta ta ta taaa! Che partita!', pitch: 1.12 },
    };
    const e = effetti[tipo];
    try {
      Vibration.vibrate(e.vibra);
      const dìJingle = () => {
        try {
          Speech.speak(testoPerVoce(e.jingle), {
            language: 'it-IT', voice: voceItalianaId, rate: 1.0, pitch: e.pitch, volume: 1,
          });
        } catch (err) {}
      };
      // In coda dopo l'annuncio, anche se la voce si sta caricando.
      if (voceItalianaPronta) dìJingle();
      else {
        Promise.race([
          cercaVoceItaliana(),
          new Promise((r) => setTimeout(r, 700)),
        ]).then(dìJingle).catch(() => {});
      }
    } catch (err) {
      // I suoni sono un extra: se non partono, il gioco continua.
    }
  }

  // Tutorial: si apre da solo la prima volta (dopo il caricamento),
  // avanza ogni 6 secondi (5 passi = circa 30 secondi), si può
  // saltare sempre e rivedere quando vuoi dalla prima schermata.
  useEffect(() => {
    if (storageReady && !tutorialDone) {
      setTutorialStep(0);
      setShowTutorial(true);
    }
    // Solo al primo caricamento: tutorialDone cambia anche chiudendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageReady]);
  useEffect(() => {
    if (!showTutorial) return;
    const t = setTimeout(() => {
      if (tutorialStep >= PASSI_TUTORIAL.length - 1) {
        setShowTutorial(false);
        setTutorialDone(true);
      } else {
        setTutorialStep(tutorialStep + 1);
      }
    }, 6000);
    return () => clearTimeout(t);
  }, [showTutorial, tutorialStep]);
  function chiudiTutorial() {
    setShowTutorial(false);
    setTutorialDone(true);
  }
  function apriTutorial() {
    setTutorialStep(0);
    setShowTutorial(true);
  }
  function togglePreferito(id: Screen) {
    setFavoriteGames((prev) => (prev.includes(id)
      ? prev.filter((x) => x !== id)
      : [...prev, id]));
  }

  function scegliStileDado(stile: StileDado) {
    if (!stile.gratis && !stiliSbloccati && !(dadoTemporaneoAttivo && wheelReward.tempDiceId === stile.id)) {
      Alert.alert('🔒 Dado da campione/Premium',
        'Questo dado personalizzato si sblocca vincendo il Torneo settimanale Lega ' +
        '(trofeo grande: 1 mese Premium gratis) oppure con Premium attivo.');
      return;
    }
    setDiceStyleId(stile.id);
    parla(`Dadi ${stile.nome} scelti!`);
  }

  function scegliSfondo(sfondo: SfondoApp) {
    if (!sfondo.gratis && !stiliSbloccati && !(sfondoTemporaneoAttivo && wheelReward.tempBgId === sfondo.id)) {
      Alert.alert('🔒 Sfondo da campione/Premium',
        'Questo sfondo si sblocca vincendo il Torneo settimanale Lega ' +
        '(trofeo grande: 1 mese Premium gratis) oppure con Premium attivo.');
      return;
    }
    setBackgroundId(sfondo.id);
    parla(`Sfondo ${sfondo.nome} scelto! Che bello!`);
  }

  function iniziaProvaPremium() {
    if (premiumTrialStart) return; // La prova gratuita si fa una volta sola.
    const ora = Date.now();
    setPremiumTrialStart(ora);
    setPremiumNow(ora);
    setBurst((b) => b + 1);
    parla('Prova Premium gratuita iniziata. Tre giorni senza pubblicità, nessun pagamento.');
  }

  function terminaProvaPremium() {
    Alert.alert(
      'Terminare la prova?',
      'Torni subito alla versione gratis con spazio pubblicità. La prova gratuita non si può ricominciare.',
      [
        { text: 'No, continua', style: 'cancel' },
        {
          text: 'Sì, termina',
          style: 'destructive',
          onPress: () => {
            // Segniamo la prova come già scaduta: gratis, senza poterla rifare.
            setPremiumTrialStart(Date.now() - PROVA_MS);
            setPremiumNow(Date.now());
            parla('Prova terminata. Versione gratis.');
          },
        },
      ],
    );
  }

  // --- Tema scelto: obblighi e quiz a tema, classico = quelli normali ---
  const temaAttivo = TEMI.find((t) => t.id === themeId) || TEMI[0];
  // Obblighi dei giocatori mescolati con quelli normali/a tema.
  // Carte vostre in gioco: solo mazzi attivi e non nascosti, carte
  // non nascoste. Family mai mescolata con Serata.
  const carteInGioco = cartePersonalizzate.filter((c) => !c.nascosta
    && mazziPersonalizzati.some((m) => m.id === c.mazzoId && m.attivo && !m.nascosto));
  const testiCarte = (tipo: TipoCarta, categorie: CategoriaMazzo[]) => carteInGioco
    .filter((c) => c.tipo === tipo && categorie.includes(c.categoria)).map((c) => c.text);
  const obblighiFamilyCarte = testiCarte('obbligo', ['family']);
  const obblighiSerataCarte = testiCarte('obbligo', ['serata', 'obblighi']);
  const obblighiAttivi = kidsMode
    ? [...OBBLIGHI_BAMBINI, ...obblighiFamilyCarte]
    : [
      ...(temaAttivo.obblighi.length ? temaAttivo.obblighi : OBBLIGHI),
      ...obblighiSerataCarte,
    ];
  const quizCarteFamily = carteInGioco
    .filter((c) => c.tipo === 'quiz' && c.categoria === 'family')
    .map((c) => ({ q: c.text, options: c.options, answer: c.answer }));
  const quizCarteSerata = carteInGioco
    .filter((c) => c.tipo === 'quiz' && c.categoria !== 'family')
    .map((c) => ({ q: c.text, options: c.options, answer: c.answer }));
  const quizAttivo = kidsMode
    ? [...QUIZ_BAMBINI, ...quizCarteFamily]
    : [...(temaAttivo.quiz.length ? temaAttivo.quiz : QUIZ), ...quizCarteSerata];

  function scegliTema(id: string) {
    setThemeId(id);
    setQuizIdx(0);
    setQuizFeedback('');
    const t = TEMI.find((x) => x.id === id) || TEMI[0];
    parla(`Tema ${t.nome} scelto! Obblighi e quiz ${t.nome}.`);
  }

  // --- Notifiche locali (push vere con server/account) ---
  function aggiungiNotifica(title: string, text: string, kind: AppNotification['kind']) {
    const n: AppNotification = {
      id: `n${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title, text, time: Date.now(), read: false, kind,
    };
    setNotifications((prev) => [n, ...prev].slice(0, 50));
    return n;
  }
  const notificheNonLette = notifications.filter((n) => !n.read).length;

  // --- Amici e inviti ---
  function aggiungiAmico() {
    const name = friendName.trim().slice(0, 40);
    if (!name) { Alert.alert('Scrivi il nome', 'Scrivi il nome dell’amico da aggiungere.'); return; }
    const f: Friend = {
      id: `f${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name, language: friendLanguage, addedAt: Date.now(),
    };
    setFriends((prev) => [...prev, f].slice(0, 100));
    setFriendName('');
    aggiungiNotifica('👥 Nuovo amico', `${name} aggiunto alla lista amici. Invitalo in partita!`, 'info');
    parla(`${name} aggiunto agli amici!`);
  }

  function testoInvitoReferral(nome = '') {
    // Nessun link finto: codice vero locale, da usare quando
    // l'app sarà pubblicata. Chi riceve lo scrive in Amici.
    return `🎲 ${nome ? `Ciao ${nome}! ` : ''}Gioca a Paga Pegno! con me: ` +
      'giochi da tavola, chi perde paga pegno 😂 ' +
      `Il mio codice invito è ${codiceReferral}. ` +
      'Scaricala quando esce e scrivi il codice in Amici e inviti. #PagaPegno';
  }
  async function condividiNativo(titolo: string, messaggio: string, url?: string) {
    // Foglio di condivisione del telefono: sceglie l'utente dove
    // mandare. Nessuna pubblicazione social automatica/finta.
    try {
      const esito = await Share.share({ title: titolo, message: messaggio, url });
      if (esito.action === Share.sharedAction) {
        setCondivisioniFatte((v) => v + 1);
        return true;
      }
      return false;
    } catch (e) {
      Alert.alert(titolo, messaggio);
      return false;
    }
  }
  async function condividiInvitoReferral(nome = '') {
    const fatto = await condividiNativo('Invito Paga Pegno!', testoInvitoReferral(nome));
    if (fatto) {
      setInvitiCondivisi((v) => v + 1);
      aggiungiNotifica('✉️ Invito condiviso', `Codice ${codiceReferral} condiviso.`, 'invito');
    }
  }
  async function invitaAmico(f: Friend) {
    await condividiInvitoReferral(f.name);
  }
  function segnaGiocatorePortato() {
    const nome = nomePortato.trim().slice(0, 40);
    if (!nome) { Alert.alert('Scrivi il nome', 'Scrivi chi è arrivato a giocare col tuo codice.'); return; }
    if (giocatoriPortati.some((x) => x.toLowerCase() === nome.toLowerCase())) {
      Alert.alert('Già segnato', `${nome} è già nella lista locale.`); return;
    }
    setGiocatoriPortati((prev) => [...prev, nome].slice(0, 100));
    setNomePortato('');
    aggiungiNotifica('🎉 Nuovo giocatore', `${nome} segnato col codice ${codiceReferral}. Premi in anteprima.`, 'invito');
    parla(`${nome} è arrivato! Giocatori portati: ${giocatoriPortati.length + 1}.`);
    festa();
  }
  function testoClassificaPartita() {
    if (!partita) return '';
    const g = giocoCatalogo(partita.giocoId);
    const righe = [...players]
      .sort((a, b) => (partita.punti[b.id] || 0) - (partita.punti[a.id] || 0))
      .map((pl, i) => `${i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`} ${pl.name}: ${partita.punti[pl.id] || 0} punti · 🔥 ${partita.strisceMax[pl.id] || 0}`);
    return `🎲 Paga Pegno! ${g.emoji} ${g.nome} · Round ${Math.min(partita.round, configRemota.rounds)}/${configRemota.rounds}\n` +
      `${righe.join('\n')}\nChi perde paga pegno! 😂 Codice invito: ${codiceReferral} #PagaPegno`;
  }
  async function condividiRisultatoPartita() {
    if (!partita) return;
    await condividiNativo('Risultato Paga Pegno!', testoClassificaPartita());
  }
  function condividiFotoClipPenalita() {
    // Consenso prima di aprire galleria e prima di condividere.
    // Obbligo segreto: il testo segreto non entra mai nel messaggio.
    Alert.alert(
      '📸 Foto/clip penalità',
      'Solo se tutti sono d’accordo. Scegli una foto o clip dalla galleria, poi decidi tu dove condividerla. Se dici no, non succede niente.',
      [
        { text: 'No, privato', style: 'cancel' },
        {
          text: 'Sì, scegli',
          onPress: async () => {
            try {
              const permesso = await ImagePicker.requestMediaLibraryPermissionsAsync();
              if (!permesso.granted) {
                Alert.alert('Permesso negato', 'Niente galleria: la penalità resta privata e si gioca lo stesso.');
                return;
              }
              const esito = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images', 'videos'], quality: 0.8,
              });
              if (esito.canceled || !esito.assets?.length) return;
              const uri = esito.assets[0].uri;
              const chi = penalita ? players.find((pl) => pl.id === penalita.playerId) : undefined;
              const dettaglio = penalita && penalita.tipo !== 'segreto' && penalita.fase !== 'riscatto'
                ? ` Penalità: ${penalita.testo}` : '';
              const messaggio = `🎲 Paga Pegno! ${chi ? `${chi.name} ha pagato pegno!` : 'Penalità fatta!'}${dettaglio} ` +
                `Chi perde paga, chi vince ride! 😂 Codice invito: ${codiceReferral} #PagaPegno`;
              Alert.alert(
                'Condividere foto/clip?',
                'Ultimo controllo: vuoi aprire il foglio di condivisione del telefono? Scegli tu dove mandarla.',
                [
                  { text: 'No, tienila privata', style: 'cancel' },
                  { text: 'Sì, condividi', onPress: () => { void condividiNativo('Penalità Paga Pegno!', messaggio, uri); } },
                ],
              );
            } catch (e) {
              Alert.alert('Non riuscita', 'Foto/clip non aperta. Nessun problema: resta tutto privato.');
            }
          },
        },
      ],
    );
  }

  function sfidaAmico(f: Friend) {
    aggiungiNotifica('⚔️ Sfida!', `${f.name} ti ha sfidato! Difendi la corona 👑`, 'sfida');
    parla(`${f.name} ti ha sfidato! Difendi la corona!`);
    festa();
  }

  function sfidaTorneoSettimanale() {
    aggiungiNotifica('🏅 Torneo settimanale Lega',
      'Nuovo torneo settimanale: vinci corona, punti Lega e 1 mese Premium gratis!', 'torneo');
    parla('Torneo settimanale Lega: difendi la corona!');
  }

  // --- 1) Coppie e squadre: 2 contro 2 o più grandi ---
  function creaSquadre(modo: '2v2' | 'tutte') {
    if (players.length < 4) {
      Alert.alert('Servono 4 giocatori', 'Per le squadre servono almeno 4 giocatori. Aggiungili in Serata o nella Festa grande.');
      return;
    }
    const inGioco = modo === '2v2' ? players.slice(0, 4) : players;
    const nuove: Team[] = [0, 1].map((i) => ({
      id: `team${i}-${Date.now()}`,
      name: `Squadra ${COLORI_SQUADRE[i][1]}`,
      emoji: COLORI_SQUADRE[i][0], color: COLORI_SQUADRE[i][2],
      playerIds: inGioco.filter((_, idx) => idx % 2 === i).map((pl) => pl.id),
      points: 0, wins: 0,
    }));
    setTeams(nuove);
    parla(modo === '2v2' ? 'Coppie pronte! Due contro due!' : 'Squadre pronte! Chi perde paga pegno insieme!');
    festa();
  }
  function aggiungiSquadra() {
    if (teams.length >= 4) { Alert.alert('Massimo 4 squadre', 'Quattro squadre bastano per una festa enorme!'); return; }
    const i = teams.length;
    setTeams((prev) => [...prev, {
      id: `team${i}-${Date.now()}`, name: `Squadra ${COLORI_SQUADRE[i][1]}`,
      emoji: COLORI_SQUADRE[i][0], color: COLORI_SQUADRE[i][2],
      playerIds: [], points: 0, wins: 0,
    }]);
  }
  function assegnaASquadra(playerId: string, teamId: string) {
    setTeams((prev) => prev.map((t) => ({
      ...t,
      playerIds: t.id === teamId
        ? Array.from(new Set([...t.playerIds, playerId]))
        : t.playerIds.filter((id) => id !== playerId),
    })));
  }
  function vittoriaSquadra(team: Team) {
    if (!team.playerIds.length) { Alert.alert('Squadra vuota', 'Metti prima i giocatori in questa squadra.'); return; }
    setTeams((prev) => prev.map((t) => (t.id === team.id
      ? { ...t, points: t.points + PUNTI.squadra, wins: t.wins + 1 } : t)));
    setPlayers((prev) => prev.map((pl) => (team.playerIds.includes(pl.id)
      ? { ...pl, wins: pl.wins + 1, stagioneVittorie: (pl.stagioneVittorie || 0) + 1 } : pl)));
    parla(`Vince ${team.name}! Più ${PUNTI.squadra} punti squadra!`);
    festa();
  }
  function pagaPegnoSquadra(team: Team) {
    const membri = players.filter((pl) => team.playerIds.includes(pl.id));
    if (!membri.length) { Alert.alert('Squadra vuota', 'Metti prima i giocatori in questa squadra.'); return; }
    const scelto = caso(obblighiAttivi);
    const testo = `${team.emoji} ${team.name} (${membri.map((m) => m.name).join(' + ')}): ${scelto} — insieme!`;
    setObbligo(testo);
    setObbligoPerId(membri[0].id);
    setObbligoPerIds(membri.map((m) => m.id));
    setMessaggio(caso(BATTUTE));
    parla(`Obbligo di squadra! ${testo}`);
    festa();
  }

  // --- 2) Obblighi creati dai giocatori ---
  function aggiungiObbligoPersonalizzato() {
    const text = customObbligoText.trim().slice(0, 120);
    if (text.length < 5) { Alert.alert('Obbligo troppo corto', 'Scrivi un obbligo divertente, almeno 5 lettere.'); return; }
    if (testoObbligoVietato(text)) {
      Alert.alert('Parola non ammessa',
        'Questo obbligo contiene una parola cattiva o parla di bere/alcol: qui mai premi per bere. Scrivine uno divertente e pulito!');
      return;
    }
    const autore = selected || players[0];
    const nuovo: CustomObbligo = {
      id: `o${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text, authorId: autore?.id || '', authorName: autore?.name || 'Giocatore',
      createdAt: Date.now(),
    };
    setCustomObblighi((prev) => [nuovo, ...prev].slice(0, 50));
    const mazzoObblighi = mazziPersonalizzati.find((m) => m.categoria === 'obblighi');
    if (mazzoObblighi) {
      setCartePersonalizzate((prev) => [{
        id: nuovo.id, mazzoId: mazzoObblighi.id, categoria: 'obblighi' as CategoriaMazzo,
        tipo: 'obbligo' as TipoCarta, text, options: [], answer: 0, nascosta: false,
        authorId: nuovo.authorId, authorName: nuovo.authorName, createdAt: nuovo.createdAt,
      }, ...prev].slice(0, 300));
    }
    setCustomObbligoText('');
    parla('Obbligo tuo aggiunto! Ora è mescolato con quelli dell’app.');
    festa();
  }


  // --- 0.4.2 Mazzi personalizzabili: CRUD mazzi e carte ---
  function mazziCategoria(cat: CategoriaMazzo = mazzoTab) {
    return mazziPersonalizzati.filter((m) => m.categoria === cat);
  }
  function mazzoCorrente() {
    return mazziPersonalizzati.find((m) => m.id === mazzoSelezionatoId)
      || mazziCategoria()[0] || mazziPersonalizzati[0];
  }
  function scegliSchedaMazzi(cat: CategoriaMazzo) {
    setMazzoTab(cat);
    const primo = mazziPersonalizzati.find((m) => m.categoria === cat);
    if (primo) setMazzoSelezionatoId(primo.id);
    setCartaInModificaId('');
  }
  function salvaMazzo() {
    const nome = nuovoMazzoNome.trim().slice(0, 40);
    if (nome.length < 2) { Alert.alert('Nome mazzo', 'Scrivi un nome breve per il mazzo.'); return; }
    if (testoObbligoVietato(nome)) { Alert.alert('Parola non ammessa', 'Scegli un nome pulito per il mazzo.'); return; }
    const cat = CATEGORIE_MAZZI.find((c) => c.id === mazzoTab);
    if (mazzoInModificaId) {
      setMazziPersonalizzati((prev) => prev.map((m) => (m.id === mazzoInModificaId ? { ...m, nome } : m)));
      setMazzoInModificaId('');
      parla(`Mazzo rinominato: ${nome}.`);
    } else {
      if (mazziPersonalizzati.length >= 30) { Alert.alert('Tanti mazzi', 'Massimo 30 mazzi su questo telefono.'); return; }
      const nuovo: MazzoPersonalizzato = {
        id: `mazzo${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        nome, emoji: cat?.emoji || '🃏', categoria: mazzoTab,
        attivo: true, nascosto: false, createdAt: Date.now(),
      };
      setMazziPersonalizzati((prev) => [...prev, nuovo]);
      setMazzoSelezionatoId(nuovo.id);
      parla(`Nuovo mazzo ${nome} creato! Aggiungi le carte col tasto rapido.`);
    }
    setNuovoMazzoNome('');
    accodaAzione('mazzo-salvato', nome);
  }
  function modificaMazzo(m: MazzoPersonalizzato) {
    setMazzoTab(m.categoria);
    setMazzoSelezionatoId(m.id);
    setMazzoInModificaId(m.id);
    setNuovoMazzoNome(m.nome);
  }
  function eliminaMazzo(m: MazzoPersonalizzato) {
    Alert.alert('Eliminare mazzo?', `${m.nome} e le sue carte vengono tolti da questo telefono.`, [
      { text: 'No', style: 'cancel' },
      { text: 'Sì, elimina', style: 'destructive', onPress: () => {
        const restanti = mazziPersonalizzati.filter((x) => x.id !== m.id);
        setMazziPersonalizzati(restanti.length ? restanti : MAZZI_DEFAULT);
        setCartePersonalizzate((prev) => prev.filter((c) => c.mazzoId !== m.id));
        const primo = restanti.find((x) => x.categoria === m.categoria) || restanti[0];
        if (primo) { setMazzoSelezionatoId(primo.id); setMazzoTab(primo.categoria); }
        accodaAzione('mazzo-eliminato', m.nome);
      } },
    ]);
  }
  function aggiungiCartaAlVolo(cat: CategoriaMazzo = mazzoTab) {
    const mazzo = mazziPersonalizzati.find((m) => m.id === mazzoSelezionatoId && m.categoria === cat)
      || mazziPersonalizzati.find((m) => m.categoria === cat);
    setMazzoTab(cat);
    if (mazzo) setMazzoSelezionatoId(mazzo.id);
    setCartaTipo(CATEGORIE_MAZZI.find((c) => c.id === cat)?.tipo || 'obbligo');
    setCartaInModificaId('');
    setCartaTesto('');
    setCartaOpzioni(['', '', '']);
    setCartaRisposta(0);
    setMostraFormCarta(true);
    setScreen('mazzi');
  }
  function salvaCarta() {
    const mazzo = mazzoCorrente();
    if (!mazzo) { Alert.alert('Nessun mazzo', 'Crea prima un mazzo in questa categoria.'); return; }
    const text = cartaTesto.trim().slice(0, 160);
    if (text.length < 5) { Alert.alert('Carta troppo corta', 'Scrivi almeno 5 lettere.'); return; }
    const opzioni = cartaOpzioni.map((o) => o.trim().slice(0, 60));
    if (cartaTipo === 'quiz' && opzioni.some((o) => o.length < 1)) {
      Alert.alert('Quiz incompleto', 'Scrivi le 3 risposte e segna quella giusta.'); return;
    }
    const vietato = testoObbligoVietato(text)
      || (cartaTipo === 'quiz' ? opzioni.map((o) => testoObbligoVietato(o)).find(Boolean) || '' : '');
    if (vietato) {
      Alert.alert('Parola non ammessa',
        'Carta bloccata dal filtro: niente parole cattive, contenuti pericolosi o bere/alcol. Mai premi per bere.');
      return;
    }
    const autore = selected || players[0];
    if (cartaInModificaId) {
      setCartePersonalizzate((prev) => prev.map((c) => (c.id === cartaInModificaId ? {
        ...c, mazzoId: mazzo.id, categoria: mazzo.categoria, tipo: cartaTipo, text,
        options: cartaTipo === 'quiz' ? opzioni : [], answer: cartaRisposta,
      } : c)));
      parla('Carta modificata e salvata sul telefono.');
    } else {
      if (cartePersonalizzate.length >= 300) { Alert.alert('Tante carte', 'Massimo 300 carte su questo telefono.'); return; }
      setCartePersonalizzate((prev) => [{
        id: `carta${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        mazzoId: mazzo.id, categoria: mazzo.categoria, tipo: cartaTipo, text,
        options: cartaTipo === 'quiz' ? opzioni : [], answer: cartaRisposta,
        nascosta: false, authorId: autore?.id || '',
        authorName: autore?.name || 'Giocatore', createdAt: Date.now(),
      }, ...prev].slice(0, 300));
      parla('Carta aggiunta al mazzo! Se il mazzo è attivo, entra subito nei giochi.');
    }
    setCartaInModificaId('');
    setCartaTesto('');
    setCartaOpzioni(['', '', '']);
    setCartaRisposta(0);
    setMostraFormCarta(false);
    accodaAzione('carta-salvata', mazzo.nome);
    festa();
  }
  function modificaCarta(c: CartaPersonalizzata) {
    setMazzoTab(c.categoria);
    setMazzoSelezionatoId(c.mazzoId);
    setCartaInModificaId(c.id);
    setCartaTipo(c.tipo);
    setCartaTesto(c.text);
    setCartaOpzioni(c.tipo === 'quiz' ? [...c.options, '', '', ''].slice(0, 3) : ['', '', '']);
    setCartaRisposta(c.answer);
    setMostraFormCarta(true);
  }
  function eliminaCarta(c: CartaPersonalizzata) {
    Alert.alert('Eliminare carta?', c.text, [
      { text: 'No', style: 'cancel' },
      { text: 'Sì, elimina', style: 'destructive', onPress: () => {
        setCartePersonalizzate((prev) => prev.filter((x) => x.id !== c.id));
        setCustomObblighi((prev) => prev.filter((x) => x.id !== c.id));
        accodaAzione('carta-eliminata', c.categoria);
      } },
    ]);
  }
  function segnalaCarta(c: CartaPersonalizzata) {
    // Segnalata = nascosta subito, in attesa dell'host. Mai in gioco.
    setCartePersonalizzate((prev) => prev.map((x) => (x.id === c.id ? { ...x, nascosta: true } : x)));
    aggiungiSegnalazione('carta', c.authorName, c.text);
    Alert.alert('🚩 Carta segnalata', 'Carta nascosta subito. L’host la controlla in Salvataggi e rete.');
  }

  // --- 3) Sfida giornaliera ---
  const oggiKey = chiaveGiorno(premiumNow);
  const missioneOggi = MISSIONI_GIORNALIERE[
    Math.floor(new Date(oggiKey + 'T12:00:00').getTime() / 86400000) % MISSIONI_GIORNALIERE.length
  ];
  const eventoOggi = eventoDelGiorno(oggiKey, kidsMode || filtroHome === 'family');
  const eventoDomani = eventoDelGiorno(
    chiaveGiorno(new Date(oggiKey + 'T12:00:00').getTime() + 86400000),
    kidsMode || filtroHome === 'family');
  // Registra statistiche personali di oggi (round, punti, record).
  function registraStat(playerId: string, delta: Partial<StatGiorno>) {
    if (!playerId) return;
    const giorno = chiaveGiorno(Date.now());
    setStatistichePersonali((prev) => {
      const giorni = { ...(prev[playerId] || {}) };
      const oggi = { ...STAT_GIORNO_VUOTA, ...(giorni[giorno] || {}) };
      (Object.keys(delta) as (keyof StatGiorno)[]).forEach((k) => {
        oggi[k] = Math.max(0, (oggi[k] || 0) + (delta[k] || 0));
      });
      giorni[giorno] = oggi;
      const chiavi = Object.keys(giorni).sort().slice(-90);
      const puliti: Record<string, StatGiorno> = {};
      chiavi.forEach((k) => { puliti[k] = giorni[k]; });
      return { ...prev, [playerId]: puliti };
    });
  }
  function statDi(playerId: string) {
    const giorni = statistichePersonali[playerId] || {};
    const totale = { ...STAT_GIORNO_VUOTA };
    let migliorGiorno = ''; let migliorRound = 0;
    Object.entries(giorni).forEach(([giorno, st]) => {
      (Object.keys(totale) as (keyof StatGiorno)[]).forEach((k) => { totale[k] += st[k] || 0; });
      if ((st.roundVinti || 0) > migliorRound) { migliorRound = st.roundVinti; migliorGiorno = giorno; }
    });
    const ultimi7 = Array.from({ length: 7 }, (_, i) => {
      const giorno = chiaveGiorno(Date.now() - (6 - i) * 86400000);
      return { giorno, stat: giorni[giorno] || STAT_GIORNO_VUOTA };
    });
    return { totale, ultimi7, migliorGiorno, migliorRound,
      giorniGiocati: Object.keys(giorni).length };
  }
  function completaSfidaGiornaliera() {
    const chi = selected || players[0];
    if (!chi) return;
    const record = dailyDone[chi.id];
    if (record?.lastDay === oggiKey) {
      Alert.alert('Già fatta oggi ✅', `${chi.name} ha già completato la sfida di oggi. Torna domani per continuare la serie!`);
      return;
    }
    const ieriKey = chiaveGiorno(Date.now() - 86400000);
    const streak = record?.lastDay === ieriKey ? (record.streak || 0) + 1 : 1;
    setDailyDone((prev) => ({
      ...prev,
      [chi.id]: { lastDay: oggiKey, streak, total: (record?.total || 0) + 1,
        bestStreak: Math.max(record?.bestStreak || 0, streak),
        history: [...(record?.history || []),
          { giorno: oggiKey, evento: `${eventoOggi.emoji} ${eventoOggi.nome}` }].slice(-30) },
    }));
    registraStat(chi.id, { sfide: 1, punti: configRemota.points.daily });
    setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
      ? { ...pl, stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + configRemota.points.daily } : pl)));
    aggiungiNotifica('🌅 Sfida giornaliera fatta!',
      `${chi.name}: +${configRemota.points.daily} punti Lega, serie di ${streak} ${streak === 1 ? 'giorno' : 'giorni'}!`, 'info');
    commentoEventoIa({
      tipo: 'sfida-giorno', nome: chi.name, faccia: '🌅', effetto: 'sfida', importante: true,
      annuncio: `Sfida del giorno fatta, ${chi.name}! ${eventoOggi.nome}. Più ${configRemota.points.daily} punti Lega! Serie di ${streak} giorni!`,
      contesto: `Sfida del giorno completata: ${eventoOggi.nome}, serie ${streak} giorni.`,
    });
    festa();
  }

  // --- 5) Festa grande fino a 20 giocatori ---
  function aggiungiNomiFesta() {
    const nomi = festaNames.split(/[\n,;]+/).map((n) => n.trim().slice(0, 30)).filter(Boolean);
    if (!nomi.length) { Alert.alert('Scrivi i nomi', 'Scrivi i nomi separati da virgola o uno per riga.'); return; }
    const spazio = MAX_GIOCATORI - players.length;
    if (spazio <= 0) { Alert.alert('Festa piena! 🎉', `Massimo ${MAX_GIOCATORI} giocatori.`); return; }
    const daAggiungere = nomi.slice(0, spazio);
    setPlayers((prev) => [...prev, ...daAggiungere.map((n, i) => nuovoGiocatore(n, prev.length + i))]);
    setFestaNames('');
    parla(`Festa grande! Aggiunti ${daAggiungere.length} giocatori. Ora siete ${players.length + daAggiungere.length}!`);
    festa();
    if (nomi.length > spazio) {
      Alert.alert('Festa piena! 🎉', `Aggiunti solo ${spazio}: massimo ${MAX_GIOCATORI} giocatori.`);
    }
  }
  function prossimoTurnoFesta() {
    if (!players.length) return;
    const prossimo = (festaTurn + 1) % players.length;
    setFestaTurn(prossimo);
    setFestaSecondi(30);
    setSelectedId(players[prossimo].id);
    parla(`Tocca a ${players[prossimo].name}! Trenta secondi!`);
  }
  useEffect(() => {
    if (!festaRunning) return;
    const timer = setInterval(() => {
      setFestaSecondi((sec) => {
        if (sec <= 1) {
          setFestaTurn((turn) => {
            const prossimo = players.length ? (turn + 1) % players.length : 0;
            if (players[prossimo]) setSelectedId(players[prossimo].id);
            return prossimo;
          });
          return 30;
        }
        return sec - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [festaRunning, players]);

  // --- Video obbligo TikTok: sempre a scelta, consenso chiaro ---
  const testoVideoPronto = `🎲 Ho pagato pegno su Paga Pegno! ${obbligo ? `Obbligo: ${obbligo}. ` : ''}` +
    'Chi perde paga, chi vince ride! 😂 #PagaPegno #ChiPerdePaga #GiochiDaTavola';

  async function registraVideoObbligo() {
    // Consenso chiaro prima di registrare: mai obbligatorio.
    Alert.alert(
      '🎵 Video a scelta tua',
      'Registrare il video è facoltativo: puoi giocare e pagare il pegno anche senza video. ' +
        'Vuoi registrare adesso? Il video resta sul tuo telefono finché non decidi tu di condividerlo.',
      [
        { text: 'No, senza video', style: 'cancel' },
        {
          text: 'Sì, registro io',
          onPress: async () => {
            try {
              let cam = cameraPerm;
              if (!cam || !cam.granted) cam = await requestCameraPerm();
              let mic = micPerm;
              if (!mic || !mic.granted) mic = await requestMicPerm();
              if (!cam.granted) {
                setVideoMsg('Permesso fotocamera negato: niente video, si gioca lo stesso tranquillamente.');
                return;
              }
              if (!cameraRef.current) { setVideoMsg('Fotocamera non pronta, riprova tra un attimo.'); return; }
              setVideoRecording(true);
              setVideoMsg('🔴 Sto registrando… fai l’obbligo! Tocca STOP quando hai finito (max 60 secondi).');
              const esito = await cameraRef.current.recordAsync({ maxDuration: 60 });
              setVideoRecording(false);
              if (esito && esito.uri) {
                setVideoUri(esito.uri);
                setVideoMsg('✅ Video pronto sul tuo telefono. Condividerlo è a scelta tua: tocca Condividi solo se vuoi postarlo.');
                festa();
              } else {
                setVideoMsg('Video non salvato. Puoi riprovare o giocare senza video.');
              }
            } catch (e) {
              setVideoRecording(false);
              setVideoMsg('Registrazione non riuscita. Nessun problema: il video è facoltativo, si gioca lo stesso.');
            }
          },
        },
      ],
    );
  }

  function fermaVideoObbligo() {
    try { cameraRef.current?.stopRecording(); } catch (e) {}
  }

  async function condividiVideoObbligo() {
    // Consenso chiaro anche prima di condividere/postare.
    Alert.alert(
      'Condividere il video?',
      'Solo se vuoi tu: il video viene condiviso/postato dove scegli tu (es. TikTok). ' +
        'Se dici no, resta solo sul tuo telefono.',
      [
        { text: 'No, tienilo privato', style: 'cancel' },
        {
          text: 'Sì, condividi',
          onPress: async () => {
            try {
              await Share.share({
                title: 'Paga Pegno! Video obbligo',
                message: videoUri ? `${testoVideoPronto}\n${videoUri}` : testoVideoPronto,
                url: videoUri || undefined,
              });
            } catch (e) { Alert.alert('Testo pronto da postare', testoVideoPronto); }
          },
        },
      ],
    );
  }

  // --- Chat di partita ---
  const chatAuthor = players.find((p) => p.id === chatAuthorId) || players[0];

  // Livello filtro vero: bambini = massimo sempre, altrimenti la
  // scelta dell'host (normale = stelle, forte = blocco messaggio).
  const livelloFiltroChat: LivelloFiltroChat | 'massimo' = kidsMode ? 'massimo' : chatFilterLevel;

  // Avviso per insulto/parola cattiva. Regola di Amine: 1/3, 2/3 e
  // al terzo avviso 3/3 il giocatore viene BANNATO dalla chat/stanza.
  // Contatore salvato sul telefono (sta nel giocatore, in AsyncStorage).
  function avvisoChat(chi: Player): number {
    const avvisi = Math.min(3, (chi.chatWarnings || 0) + 1);
    const bannato = avvisi >= 3;
    aggiorna(chi.id, { chatWarnings: avvisi, chatBanned: bannato });
    if (bannato) {
      setChatAvvisoMsg(`🚫 ${chi.name}: avviso 3/3, BANNATO dalla chat/stanza. Solo l'host può sbloccarlo dalle impostazioni qui sotto.`);
      aggiungiNotifica('🚫 Giocatore bannato dalla chat',
        `${chi.name} ha preso il terzo avviso (3/3) per insulti/parole cattive ed è bannato dalla chat/stanza.`, 'info');
      Alert.alert('🚫 Bannato dalla chat',
        `${chi.name}, questo è l'avviso 3/3: sei bannato dalla chat/stanza. Solo l'host può sbloccarti dalle impostazioni.`);
    } else {
      setChatAvvisoMsg(`⚠️ ${chi.name}: avviso ${avvisi}/3 per parola cattiva. Al terzo avviso (3/3) scatta il ban dalla chat/stanza. Giochiamo gentili! 💛`);
      Alert.alert(`⚠️ Avviso ${avvisi}/3`,
        `${chi.name}, niente insulti e parole cattive in chat. Questo è l'avviso ${avvisi}/3: al terzo (3/3) vieni bannato dalla chat/stanza.`);
    }
    return avvisi;
  }

  function inviaMessaggioChat(testo: string, emoji?: string, gift?: string): boolean {
    const pulito = testo.trim();
    if (!pulito || !chatAuthor) return false;
    // Bannato (3 avvisi) o bloccato dall'host: niente chat, niente
    // emoji, niente regali, finché l'host non sblocca.
    if (chatAuthor.chatBanned) {
      setChatAvvisoMsg(`🚫 ${chatAuthor.name} è bannato dalla chat/stanza (avviso 3/3). Solo l'host può sbloccarlo dalle impostazioni qui sotto.`);
      Alert.alert('🚫 Bannato dalla chat',
        `${chatAuthor.name} è bannato dalla chat/stanza dopo il terzo avviso (3/3). Solo l'host può sbloccarlo dalle impostazioni.`);
      return false;
    }
    if (chatAuthor.chatBlocked) {
      setChatAvvisoMsg(`🔇 ${chatAuthor.name} è bloccato in chat dall'host.`);
      Alert.alert('🔇 Giocatore bloccato', `${chatAuthor.name} è bloccato in chat dall'host e non può scrivere.`);
      return false;
    }
    // Filtro insulti/parole cattive (italiano + inglese). Emoji,
    // regali e messaggi rapidi sono già puliti e passano sempre.
    let testoFinale = pulito.slice(0, 300);
    if (!emoji && !gift) {
      const esito = analizzaTestoChat(testoFinale, livelloFiltroChat);
      if (esito.trovata) {
        const avvisi = avvisoChat(chatAuthor);
        if (avvisi >= 3) return false; // ban immediato: messaggio fermo
        if (livelloFiltroChat !== 'normale') {
          // Forte / bambini massimo: messaggio bloccato del tutto.
          return false;
        }
        // Normale: parte coperto con le stelle, parola mai visibile.
        testoFinale = esito.censurato;
      }
    }
    const msg: ChatMessage = {
      id: `c${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      playerId: chatAuthor.id,
      playerName: chatAuthor.name,
      playerPhoto: chatAuthor.photo || undefined,
      playerAvatarEmoji: chatAuthor.avatarEmoji,
      playerAvatarColor: chatAuthor.avatarColor,
      playerBio: chatAuthor.bio || undefined,
      text: testoFinale,
      emoji,
      gift,
      time: Date.now(),
    };
    setChatMessages((prev) => [...prev, msg].slice(-100));
    if (gift) { lanciaEmojiVolante(gift); setTimeout(() => lanciaEmojiVolante(gift), 250); }
    else if (emoji) lanciaEmojiVolante(emoji);
    // Il dado reagisce a chi scrive/manda regali, sempre col nome:
    // regali ed emoji anche a voce, messaggi normali solo nel fumetto
    // (così non parla sopra ogni riga di chat).
    if (gift) dadoDice(fraseComica(FRASI_REGALO_DADO, chatAuthor.name), '🎁');
    else if (emoji) dadoDice(fraseComica(FRASI_EMOJI_DADO, chatAuthor.name), emoji);
    else dadoDice(fraseComica(FRASI_CHAT_DADO, chatAuthor.name), '💬', false, false);
    return true;
  }

  // Segnala un giocatore (locale su questo telefono): conta la
  // segnalazione e avvisa l'host. Online vero: segnalazione al server.
  function segnalaGiocatoreChat(chi: Player) {
    aggiungiSegnalazione('chat', chi.name, 'Segnalato in chat');
    aggiorna(chi.id, { chatReports: (chi.chatReports || 0) + 1 });
    aggiungiNotifica('🚩 Giocatore segnalato in chat',
      `${chi.name} è stato segnalato in chat (${(chi.chatReports || 0) + 1} segnalazioni). L'host può bloccarlo qui sotto.`, 'info');
    setChatAvvisoMsg(`🚩 ${chi.name} segnalato (${(chi.chatReports || 0) + 1} segnalazioni). Grazie, giochiamo gentili! 💛`);
    Alert.alert('🚩 Segnalazione inviata',
      `${chi.name} è stato segnalato. Se continua, l'host può bloccarlo o al terzo avviso scatta il ban.`);
  }
  // Blocca/sblocca a mano (host): chi è bloccato non scrive in chat.
  function bloccaGiocatoreChat(chi: Player) {
    const nuovo = !chi.chatBlocked;
    aggiorna(chi.id, { chatBlocked: nuovo });
    setChatAvvisoMsg(nuovo
      ? `🔇 ${chi.name} bloccato in chat dall'host.`
      : `🔊 ${chi.name} sbloccato: può di nuovo scrivere in chat.`);
  }
  // Sblocco dal ban SOLO da impostazioni/host: azzera anche gli avvisi.
  function sbloccaBanChat(chi: Player) {
    Alert.alert('Sbloccare dal ban?',
      `Solo l'host può farlo: ${chi.name} torna in chat/stanza e gli avvisi ripartono da 0/3.`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sì, sblocca (host)',
          onPress: () => {
            aggiorna(chi.id, { chatBanned: false, chatWarnings: 0, chatBlocked: false });
            setChatAvvisoMsg(`✅ ${chi.name} sbloccato dall'host: avvisi azzerati (0/3), può tornare in chat/stanza.`);
          },
        },
      ]);
  }

  function lanciaEmojiVolante(emoji: string) {
    const id = `e${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const anim = new Animated.Value(0);
    const x = 20 + Math.random() * 280;
    setFlyingEmoji((prev) => [...prev.slice(-11), { id, emoji, x, anim }]);
    Animated.timing(anim, {
      toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true,
    }).start(() => setFlyingEmoji((prev) => prev.filter((f) => f.id !== id)));
  }

  // --- Lingue e Online ---
  const miaLingua = linguaDi(appLanguage);
  const filtroOnlineCodice = onlineFilter === 'mia' ? appLanguage : onlineFilter;
  const stanzeVisibili = STANZE_ANTEPRIMA.filter(
    (st) => filtroOnlineCodice === 'tutte' || st.lingua === filtroOnlineCodice,
  );

  function scegliLinguaApp(code: string) {
    setAppLanguage(code);
    setOnlineFilter('mia');
    const l = linguaDi(code);
    parla(`Lingua scelta: ${l.nome}. Online cercherai persone che parlano ${l.nome}.`, true, l.locale);
  }

  function cercaPartitaOnline() {
    // Matchmaking vero non ancora attivo: niente finta ricerca infinita,
    // diciamo onestamente cosa manca (server gratuito + account email).
    setOnlineSearching(true);
    parla(`Cerco una partita in ${miaLingua.nome}, con persone che parlano la tua lingua.`, true, miaLingua.locale);
    setTimeout(() => {
      setOnlineSearching(false);
      Alert.alert(
        '🌍 Online quasi pronto',
        `La ricerca di partite in ${miaLingua.flag} ${miaLingua.nome} è pronta nella schermata, ` +
          'ma il collegamento vero con altre persone si attiva con server gratuito e account email. ' +
          'Per ora giocate su un telefono, con chat ed emoji durante la partita.',
      );
    }, 1200);
  }

  // --- Account / Registrazione ---
  function scegliProviderAccount(provider: AccountProvider) {
    setAccount((a) => ({ ...a, provider }));
    setAccountMsg('');
    if (provider === 'facebook' || provider === 'instagram' || provider === 'tiktok') {
      const nome = provider === 'facebook' ? 'Facebook' : provider === 'instagram' ? 'Instagram' : 'TikTok';
      const sviluppatore = provider === 'tiktok' ? 'TikTok' : 'Meta';
      Alert.alert(
        `Continua con ${nome}`,
        `Il login vero con ${nome} si collega alla pubblicazione con un'app sviluppatore ${sviluppatore} ` +
          'e il server gratuito: ora non ti chiediamo nessuna password e non fingiamo ' +
          'nessun accesso. Intanto prepara qui sotto nome, bio e lingua: quando sarà ' +
          `collegato, con il tuo permesso potremo importare anche la foto profilo da ${nome}.`,
      );
      parla(`Registrazione con ${nome}: login vero in arrivo. Prepara il tuo profilo.`);
    } else {
      parla('Registrazione con email: scrivi email, nome, bio e lingua.');
    }
  }

  function salvaProfiloAccount() {
    const email = account.email.trim();
    const name = account.name.trim();
    if (!account.provider) {
      Alert.alert('Scegli come registrarti', 'Tocca Continua con Facebook, Instagram, TikTok oppure email.');
      return;
    }
    if (account.provider === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      Alert.alert('Email non valida', 'Controlla l’email: deve essere tipo nome@esempio.it.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      Alert.alert('Email non valida', 'Controlla l’email oppure lasciala vuota per ora.');
      return;
    }
    if (!name) {
      Alert.alert('Manca il nome', 'Scrivi il nome che vedranno gli amici in partita e in classifica.');
      return;
    }
    const pronto: AccountProfile = {
      ...account, email, name, bio: account.bio.trim().slice(0, BIO_MAX), savedAt: Date.now(),
    };
    setAccount(pronto);
    setAppLanguage(pronto.language);
    setOnlineFilter('mia');
    // Il profilo pronto diventa il primo giocatore: nome, bio e lingua
    // si vedono subito in giocatori, classifiche e chat.
    setPlayers((prev) => prev.map((pl, i) => (i === 0
      ? { ...pl, name, bio: pronto.bio, language: pronto.language }
      : pl)));
    setAccountMsg(
      '✅ Profilo pronto salvato su questo telefono. Login vero e sincronizzazione ' +
      'arrivano con Meta/server gratuito alla pubblicazione: nessun dato è stato inviato.',
    );
    setBurst((b) => b + 1);
    parla(`Profilo pronto, ${name}. Registrazione vera in arrivo alla pubblicazione.`);
  }

  const selected = useMemo(
    () => players.find((p) => p.id === selectedId) || players[0],
    [players, selectedId],
  );

  // Personalizza: saldo vero = punti Lega + punti serata del giocatore
  // scelto, meno i punti già spesi per Migliora. Mai punti per bere.
  const puntiGuadagnatiCarte = selected
    ? puntiStagione(selected) + puntiSerata(selected) : 0;
  const saldoPuntiCarte = Math.max(0, puntiGuadagnatiCarte - puntiSpesiCarte);
  function livelloCarta(chiave: string) {
    return Math.min(LIVELLO_CARTA_MAX, Math.max(1, livelliCarte[chiave] || 1));
  }
  function miglioraCarta(chiave: string, nome: string, sbloccata: boolean) {
    if (!sbloccata) {
      Alert.alert('🔒 Carta da campione/Premium',
        'Prima sbloccala vincendo il Torneo settimanale Lega oppure con Premium attivo: poi potrai migliorarla con i punti.');
      return;
    }
    const livello = livelloCarta(chiave);
    if (livello >= LIVELLO_CARTA_MAX) {
      Alert.alert('⭐ Livello massimo', `${nome} è già al livello ${LIVELLO_CARTA_MAX}: carta leggendaria!`);
      return;
    }
    const costo = COSTI_MIGLIORA_CARTA[livello - 1];
    if (saldoPuntiCarte < costo) {
      Alert.alert('🪙 Punti non bastano',
        `Per migliorare ${nome} servono ${costo} punti, ne hai ${saldoPuntiCarte} (Lega + serata di ${selected ? selected.name : 'giocatore'}, meno quelli già spesi). Gioca, paga pegni e bevi acqua per guadagnarne altri: mai punti per bere alcol.`);
      return;
    }
    Alert.alert('⬆️ Migliora carta',
      `Migliorare ${nome} dal livello ${livello} al ${livello + 1} per ${costo} punti? Saldo dopo: ${saldoPuntiCarte - costo} punti.`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: `Sì, migliora (${costo} 🪙)`,
          onPress: () => {
            setLivelliCarte((prev) => ({ ...prev, [chiave]: livello + 1 }));
            setPuntiSpesiCarte((prev) => prev + costo);
            setBurst((b) => b + 1);
            suono('vittoria');
            parla(`${nome} migliorata! Livello ${livello + 1}! Che spettacolo!`);
          },
        },
      ]);
  }

  // I campi data del Profilo seguono il giocatore scelto e la sua
  // data salvata (anche quando arriva dai vecchi salvataggi).
  useEffect(() => {
    const parti = (selected?.birthDate || '').split('-');
    setBirthYear(parti[0] || '');
    setBirthMonth(parti[1] || '');
    setBirthDay(parti[2] || '');
  }, [selectedId, selected?.birthDate]);

  // Modalità alcol solo maggiorenni: se un giocatore presente ha la
  // data di nascita e risulta sotto i 18 anni, l'alcol si spegne.
  useEffect(() => {
    if (alcoholMode && (!alcolProvaCreatore || players.some(minorenneConData))) setAlcoholMode(false);
  }, [alcoholMode, alcolProvaCreatore, players]);

  // Accensione alcol: solo con sblocco a pagamento (anteprima: prova
  // creatore) e conferma 18+ ogni volta. Nessun pagamento vero ora.
  function cambiaModalitaAlcol(v: boolean) {
    if (!v) { setAlcoholMode(false); parla('Modalità senza alcol.'); return; }
    if (kidsMode) return;
    if (players.some(minorenneConData)) {
      Alert.alert('Modalità alcol solo 18+', 'Un giocatore è sotto i 18 anni: alcol spento.');
      return;
    }
    if (!alcolProvaCreatore) {
      Alert.alert('🔒 Modalità alcol a pagamento',
        'Sblocco alcol: 1,99 €, solo 18+. Anteprima: presto, adesso nessun pagamento. Gratis giochi senza alcol.',
        [{ text: 'Ho 18+ anni', onPress: () => Alert.alert('🔒 Ancora bloccata', 'Grazie! Lo sblocco a pagamento arriva presto. Adesso: senza alcol.') },
         { text: 'Annulla', style: 'cancel' }]);
      return;
    }
    Alert.alert('🍹 Conferma 18+',
      'Tutti i giocatori hanno 18+ anni? Max 4 shot, Passa sempre, allergie e non beve rispettati.',
      [{ text: 'Sì, tutti 18+', onPress: () => { setAlcoholMode(true); parla('Modalità con alcol, solo maggiorenni.'); } },
       { text: 'No, annulla', style: 'cancel' }]);
  }

  function salvaDataNascita() {
    if (!selected) return;
    const g = birthDay.trim(); const m = birthMonth.trim(); const a = birthYear.trim();
    if (!g && !m && !a) {
      aggiorna(selected.id, { birthDate: '', showBirthDate: false });
      Alert.alert('Data di nascita tolta', 'La data di nascita è facoltativa: profilo salvato senza data.');
      return;
    }
    const giorno = Number(g); const mese = Number(m); const anno = Number(a);
    const candidata = `${String(anno).padStart(4, '0')}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;
    const pulita = g && m && a.length === 4 ? pulisciDataNascita(candidata) : '';
    if (!pulita) {
      Alert.alert(
        'Data non valida',
        'Scrivi giorno, mese e anno veri (esempio: 12 · 05 · 2000), oppure lascia tutti e tre vuoti: la data è facoltativa.',
      );
      return;
    }
    aggiorna(selected.id, { birthDate: pulita });
    const eta = etaDaDataNascita(pulita);
    parla(eta !== null && eta >= 18
      ? `Data di nascita salvata. Hai ${eta} anni, maggiorenne.`
      : `Data di nascita salvata. Hai ${eta} anni: modalità alcol spenta, solo senza alcol.`);
  }

  const campioneAcqua = useMemo(() => {
    let best: Player | null = null;
    for (const p of players) if (!best || p.water > best.water) best = p;
    return best && best.water > 0 ? best : null;
  }, [players]);

  // Trofeo più grande: chi ha bevuto più shot. Solo titolo e corona,
  // mai altri shot in premio. Massimo MAX_SHOT resta sempre.
  const reShot = useMemo(() => {
    let best: Player | null = null;
    for (const p of players) if (!best || p.shots > best.shots) best = p;
    return best && best.shots > 0 ? best : null;
  }, [players]);

  // Livelli pareggiati: chi ha bevuto di più viene frenato con acqua/pausa.
  const minShot = players.length ? Math.min(...players.map((p) => p.shots)) : 0;
  const daFrenare = selected && selected.shots >= minShot + 2 && selected.shots > 0;

  function aggiorna(id: string, patch: Partial<Player>) {
    // Ultima difesa sul limite: nessuno shot sopra MAX_SHOT, da
    // qualsiasi schermata arrivi l'aggiornamento.
    const pulita = typeof patch.shots === 'number'
      ? { ...patch, shots: Math.max(0, Math.min(MAX_SHOT, Math.floor(patch.shots) || 0)) }
      : patch;
    setPlayers((prev) => prev.map((p) => (p.id === id ? { ...p, ...pulita } : p)));
  }

  function festa() {
    setBurst((b) => b + 1);
  }

  // --- Dado parlante: fumetto animato + voce comica chiara ---
  // Reagisce a TUTTI i giocatori, sempre col nome: vittorie,
  // sconfitte, obblighi, chat, regali e turni lenti.
  function dadoDice(testo: string, faccia = '😄', urgente = false, aVoce = true) {
    setDadoMsg(testo);
    setDadoFace(faccia);
    setDadoUrgente(urgente);
    setMascotMsg(testo);
    setMascotFace(faccia);
    // Animazione: il dado si scuote ridendo (più forte se urgente).
    dadoWiggle.setValue(0);
    Animated.sequence([
      Animated.timing(dadoWiggle, { toValue: 1, duration: urgente ? 90 : 140, useNativeDriver: true }),
      Animated.timing(dadoWiggle, { toValue: -1, duration: urgente ? 90 : 140, useNativeDriver: true }),
      Animated.timing(dadoWiggle, { toValue: 1, duration: urgente ? 90 : 140, useNativeDriver: true }),
      Animated.timing(dadoWiggle, { toValue: 0, duration: urgente ? 90 : 140, useNativeDriver: true }),
    ]).start();
    if (aVoce && dadoParlanteAttivo && voceComicaAttiva) {
      parla(testo, true, 'it-IT',
        urgente ? 'urgente' : faccia === '🏆' || faccia === '🎉' || faccia === '🎁' ? 'festa' : 'scherzo');
    }
  }
  // Ogni tocco sullo schermo = il giocatore si sta muovendo: i
  // richiami "Dai, sbrigati!" si fermano e il timer riparte da zero.
  function registraAttivita() {
    if (dadoUrgente) setDadoUrgente(false);
    const ora = Date.now();
    // Il tocco riavvia i richiami del dado, ma ridisegnare tutta
    // l'app a ogni tocco la rallenta: tick al massimo ogni 2 secondi.
    if (ora - ultimaAttivitaRef.current >= 2000) setAttivitaTick((t) => t + 1);
    ultimaAttivitaRef.current = ora;
  }

  // --- Dado che ascolta la conversazione e commenta con calma ---
  // Regole di Amine: commenta solo OGNI TANTO, non sempre, con
  // molta calma senza disturbare; sempre commenti comici, il
  // programma deve essere comico per non far annoiare la gente;
  // ogni tanto tira fuori il nome di un giocatore per prenderlo
  // in giro divertente, mai offensivo. Voce umana chiara comica.
  // Privacy: microfono SOLO col consenso di tutti, spia rossa
  // sempre visibile, bottone per spegnere subito, nessuna
  // registrazione salvata e nessuna parola salvata in memoria.
  function avviaAscoltoInterno() {
    if (!ascoltoVuoleRef.current || ascoltoParlaRef.current) return;
    try {
      ExpoSpeechRecognitionModule.start({
        lang: linguaDi(appLanguage).locale,
        interimResults: true,
        continuous: true,
        maxAlternatives: 1,
      });
    } catch (e) {
      setAscoltoStato('Ascolto non partito: riprova col bottone.');
    }
  }
  function programmaRiavvioAscolto(ms = 700) {
    if (ascoltoRestartRef.current) clearTimeout(ascoltoRestartRef.current);
    ascoltoRestartRef.current = setTimeout(() => {
      if (ascoltoVuoleRef.current && !ascoltoParlaRef.current) avviaAscoltoInterno();
    }, ms);
  }
  function spegniAscolto(messaggio = 'Ascolto spento. Il dado non sente più niente.') {
    ascoltoVuoleRef.current = false;
    ascoltoParlaRef.current = false;
    if (ascoltoRestartRef.current) clearTimeout(ascoltoRestartRef.current);
    try { ExpoSpeechRecognitionModule.abort(); } catch (e) {
      try { ExpoSpeechRecognitionModule.stop(); } catch (e2) {}
    }
    setAscoltoAttivo(false);
    setAscoltoStato(messaggio);
    ascoltoUltimaFraseRef.current = '';
  }
  function commentoCalmoDado(testo: string, faccia = '😄', grintoso = false) {
    // Mentre il dado parla, il microfono si ferma: non deve
    // ascoltare la propria voce. Riparte da solo dopo, con calma.
    ascoltoParlaRef.current = true;
    ascoltoUltimoCommentoRef.current = Date.now();
    try { ExpoSpeechRecognitionModule.stop(); } catch (e) {}
    dadoDice(testo, faccia, grintoso);
    const durata = Math.min(9000, 2200 + testo.length * 75);
    programmaRiavvioAscolto(durata);
    setTimeout(() => { ascoltoParlaRef.current = false; }, durata - 400);
  }
  // IA vera gratis: chiama la Edge Function bright-function su
  // Supabase, che parla con Gemini usando la chiave segreta solo
  // sul server. Qui viaggiano solo la frase/domanda e i nomi dei
  // giocatori, mai audio e mai registrazioni. Qualsiasi problema
  // (spenta, non collegata, offline, limite gratis) ritorna null
  // e il dado usa le frasi comiche locali: il gioco non si ferma.
  async function chiediIaDado(
    tipo: 'domanda' | 'commento' | 'grintoso',
    testo: string,
    timeoutMs = 12000,
  ): Promise<string | null> {
    if (!iaDadoAttiva) return null;
    const base = iaSupabaseUrl.trim().replace(/\/+$/, '');
    const chiavePubblica = iaChiavePubblica.trim();
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base)) return null;
    if (!chiavePubblica || chiavePubblica.startsWith('sb_secret')) return null;
    const chiaveCache = `${tipo}|${testo.slice(0, 200)}|${kidsMode ? 'family' : 'serata'}`;
    const inCache = cacheIaDado.get(chiaveCache);
    if (inCache && inCache.scade > Date.now()) return inCache.testo;
    try {
      const risposta = await fetchConTimeout(`${base}/functions/v1/bright-function`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: chiavePubblica,
          Authorization: `Bearer ${chiavePubblica}`,
        },
        body: JSON.stringify({
          tipo,
          testo: testo.slice(0, 500),
          giocatori: players.map((pl) => pl.name).slice(0, 20),
          lingua: linguaDi(appLanguage).nome,
          mascotte: mascotte.nome,
          bambini: kidsMode,
        }),
      }, timeoutMs);
      if (!risposta.ok) return null;
      const dati = await risposta.json().catch(() => null);
      const frase = typeof dati?.testo === 'string'
        ? dati.testo.replace(/[*_#`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300)
        : '';
      if (!frase || analizzaTestoChat(frase, 'forte').trovata) return null;
      if (cacheIaDado.size > 40) cacheIaDado.clear();
      cacheIaDado.set(chiaveCache, { testo: frase, scade: Date.now() + 60 * 1000 });
      return frase;
    } catch (e) {
      return null;
    }
  }
  // 0.4.3: commento vocale dinamico sugli eventi di partita.
  // L'annuncio essenziale + battuta locale parte subito con la
  // stessa voce umana del dado; l'IA (bright-function) aggiunge
  // una frase nuova dopo, senza bloccare il gioco. Se IA spenta,
  // offline o lenta: resta il fallback comico locale. Frequenza:
  // rara = solo eventi importanti, normale = con pausa, spesso =
  // quasi sempre. Mai insulti, mai alcol, Passa sempre possibile.
  function commentoEventoIa(opzioni: {
    tipo: TipoCommentoDado;
    nome?: string;
    annuncio: string;
    contesto: string;
    faccia?: string;
    effetto?: 'vittoria' | 'pegno' | 'fatto' | 'musica' | 'sorpresa' | 'striscia' | 'sfida' | 'riepilogo';
    importante?: boolean;
  }) {
    const nome = opzioni.nome || 'Campione';
    const locale = fraseComica(FRASI_COMMENTO_DADO[opzioni.tipo], nome);
    ultimoAnnuncioEventoRef.current = Date.now();
    if (opzioni.effetto) suono(opzioni.effetto);
    if (dadoParlanteAttivo && voceComicaAttiva) {
      dadoDice(`${opzioni.annuncio} ${locale}`, opzioni.faccia || '🎲');
    } else if (voceComicaAttiva) {
      parla(opzioni.annuncio);
    }
    if (!commentiIaAttivi || !iaDadoAttiva || !dadoParlanteAttivo || !voceComicaAttiva) return;
    const ora = Date.now();
    const pausa = frequenzaCommenti === 'spesso' ? 4000 : 15000;
    if (frequenzaCommenti === 'rara' && !opzioni.importante) return;
    if (!opzioni.importante && ora - ultimoCommentoIaRef.current < pausa) return;
    ultimoCommentoIaRef.current = ora;
    const token = ++commentoIaTokenRef.current;
    const prompt = [
      'Sei Pegnetto, dado comico di Paga Pegno. Una sola frase breve,',
      'massimo 18 parole, in italiano, divertente e gentile.',
      'Mai insulti, mai umiliare, mai incoraggiare a bere alcol,',
      'mai premi per bere. Ricorda che si può sempre passare.',
      kidsMode || filtroHome === 'family' ? 'Modalità Family: dolce, zero alcol.' : 'Modalità Serata: allegra e sicura.',
      `Evento: ${opzioni.tipo}. Giocatore: ${nome}. Contesto: ${opzioni.contesto}`,
    ].join(' ');
    chiediIaDado('commento', prompt, 6000)
      .then((ia) => {
        if (!ia || token !== commentoIaTokenRef.current) return;
        const pulita = ia.replace(/\s+/g, ' ').trim().slice(0, 180);
        // Ultima difesa: niente alcol/insulti anche se l'IA sbaglia.
        if (!pulita || /(alcol|shot|birra|vino|vodka|whisky)/i.test(pulita)) return;
        if (analizzaTestoChat(pulita, 'forte').trovata) return;
        // Aspetta che l'annuncio essenziale finisca: niente tagli.
        const attesa = Math.min(8000, 2600 + opzioni.annuncio.length * 55);
        setTimeout(() => {
          if (token === commentoIaTokenRef.current) {
            dadoDice(pulita, opzioni.faccia || '🤖');
          }
        }, attesa);
      })
      .catch(() => {});
  }
  async function provaIaDado() {
    if (iaInCorso) return;
    if (!iaDadoAttiva) {
      setIaStato('Accendi prima IA vera del dado: SÌ, poi prova.');
      return;
    }
    setIaInCorso(true);
    setIaStato('Provo l’IA del dado…');
    const frase = await chiediIaDado('domanda', 'Presentati in una frase comica e di’ che sei collegato.');
    setIaInCorso(false);
    if (frase) {
      setIaStato('✅ IA vera collegata e funzionante.');
      dadoDice(frase, '🤖');
    } else {
      setIaStato('IA non collegata o non raggiungibile: il dado usa le frasi locali. Controlla indirizzo, chiave pubblica e funzione bright-function.');
    }
  }
  function apriAreaCreatore() {
    // Codice creatore controllato con impronta numerica, non scritto
    // in chiaro nel codice. Serve solo a nascondere i campi ai clienti.
    // Toglie spazi, virgolette, apici e backtick da copia-incolla:
    // resta solo il codice semplice di 4 numeri.
    // Tiene solo le cifre: accetta spazi, virgolette, apici e
    // anche il vecchio codice lungo che finisce con le 4 cifre.
    const cifre = creatoreCodice.replace(/\D/g, '');
    const codice = cifre.length > 4 ? cifre.slice(-4) : cifre;
    let impronta = 2166136261;
    for (let i = 0; i < codice.length; i += 1) {
      // Math.imul obbligatorio: con * normale il prodotto supera
      // la precisione dei numeri JS e l'impronta esce sbagliata.
      impronta = Math.imul(impronta ^ codice.charCodeAt(i), 16777619) >>> 0;
    }
    if (impronta === 3178720666) {
      setCreatoreAperto(true);
      setCreatoreCodice('');
      setIaStato('Area creatore aperta. La chiave Gemini NON va qui: resta solo nei secret Supabase.');
    } else {
      Alert.alert('Codice non giusto', 'Controlla il codice creatore e riprova.');
    }
  }
  function analizzaConversazione(trascritto: string) {
    const frase = (trascritto || '').trim();
    if (frase.length < 3) return;
    const chiave = normalizzaPerFiltro(frase);
    if (chiave === ascoltoUltimaFraseRef.current) return;
    ascoltoUltimaFraseRef.current = chiave;
    // Chi non collabora: se rifiuta più volte, il dado diventa un
    // pochino aggressivo ma comico, mai insulti/offese vere.
    if (/(non voglio|non lo faccio|non faccio|basta|lasciami|non mi va|faccio finta|non collaboro)/.test(chiave)) {
      const chiRifiuta = players.find(
        (pl) => pl.name.trim().length >= 3
          && chiave.includes(normalizzaPerFiltro(pl.name.trim())),
      ) || selected || players[0];
      const nomeR = chiRifiuta ? chiRifiuta.name : 'Campione';
      rifiutiRef.current[nomeR] = (rifiutiRef.current[nomeR] || 0) + 1;
      if (rifiutiRef.current[nomeR] >= 2
        && Date.now() - ascoltoUltimoCommentoRef.current >= 15000) {
        const locale = fraseComica(FRASI_DADO_GRINTOSO, nomeR);
        ascoltoUltimoCommentoRef.current = Date.now();
        chiediIaDado('grintoso', `${nomeR} non collabora e ha detto: ${frase}`)
          .then((ia) => { if (ascoltoVuoleRef.current) commentoCalmoDado(ia || locale, '😤', true); })
          .catch(() => { if (ascoltoVuoleRef.current) commentoCalmoDado(locale, '😤', true); });
      }
      return;
    }
    // Con molta calma: al massimo un commento ogni ~50 secondi,
    // mai di continuo, per non disturbare la conversazione.
    if (Date.now() - ascoltoUltimoCommentoRef.current < 50000) return;
    const t = chiave;
    const giocatoreNominato = players.find(
      (pl) => pl.name.trim().length >= 3
        && t.includes(normalizzaPerFiltro(pl.name.trim())),
    );
    let commento = '';
    let faccia = '😄';
    if (analizzaTestoChat(frase, 'forte').trovata) {
      commento = 'Ehi, parole dolci ragazzi! Qui si ride, non si insulta. Il dado fa il paciere, con calma.';
      faccia = '🕊️';
    } else if (/(ahah|ah ah|haha|ridere|risata|troppo forte)/.test(t)) {
      commento = caso(FRASI_ASCOLTO_RISATE); faccia = '🤣';
    } else if (/(pegno|obbligo|ruota|perde|perso|pagare)/.test(t)) {
      commento = caso(FRASI_ASCOLTO_PEGNO); faccia = '🎡';
    } else if (/(vinco|vittoria|campione|primo|fortissimo)/.test(t)) {
      commento = caso(FRASI_ASCOLTO_VITTORIA); faccia = '🏆';
    } else if (/(acqua|bere|shot|bicchiere)/.test(t)) {
      commento = 'Acqua e calma, ragazzi: il trofeo acqua brilla e nessuno deve esagerare.';
      faccia = '💧';
    } else if (/(paura|aiuto|non voglio|no no)/.test(t)) {
      commento = 'Tranquilli, è solo un gioco: si ride, si paga pegno e si va avanti col sorriso.';
      faccia = '🤗';
    } else if (giocatoreNominato) {
      commento = fraseComica(FRASI_ASCOLTO_NOME, giocatoreNominato.name);
      faccia = '👀';
    } else if (frase.length >= 25 && Math.random() < 0.35) {
      // Solo ogni tanto un commento tranquillo sulla chiacchierata.
      ascoltoGiriRef.current += 1;
      if (ascoltoGiriRef.current % 3 === 0 && players.length) {
        // Ogni tanto tira fuori un nome per prenderlo in giro
        // divertente, mai offensivo.
        commento = fraseComica(FRASI_PRESA_IN_GIRO_NOME, caso(players).name);
        faccia = '😜';
      } else {
        commento = caso(FRASI_ASCOLTO_CALME);
      }
    }
    if (commento) {
      const locale = commento;
      const facciaLocale = faccia;
      // Prenota il turno: un solo commento ogni tanto anche mentre
      // l'IA pensa. Se IA spenta/offline, frase locale subito.
      ascoltoUltimoCommentoRef.current = Date.now();
      chiediIaDado('commento', frase)
        .then((ia) => { if (ascoltoVuoleRef.current) commentoCalmoDado(ia || locale, facciaLocale); })
        .catch(() => { if (ascoltoVuoleRef.current) commentoCalmoDado(locale, facciaLocale); });
    }
  }
  useSpeechRecognitionEvent('start', () => {
    if (domandaVuoleRef.current) {
      setAscoltoStato('🎙️ Ti ascolto: fai la domanda al dado!');
      return;
    }
    if (ascoltoVuoleRef.current) {
      setAscoltoAttivo(true);
      setAscoltoStato('🔴 Il dado sta ascoltando con calma. Commenta solo ogni tanto.');
    }
  });
  useSpeechRecognitionEvent('end', () => {
    if (domandaVuoleRef.current) return;
    setAscoltoAttivo(false);
    // Android chiude spesso l'ascolto da solo: se i giocatori
    // vogliono ancora, riparte piano piano da solo.
    if (ascoltoVuoleRef.current && !ascoltoParlaRef.current) programmaRiavvioAscolto(900);
  });
  useSpeechRecognitionEvent('result', (event: any) => {
    const testo = event?.results?.[0]?.transcript || '';
    if (domandaVuoleRef.current) {
      if (testo && event?.isFinal) {
        domandaVuoleRef.current = false;
        try { ExpoSpeechRecognitionModule.stop(); } catch (e) {}
        setAscoltoStato('');
        setDomandaDado(String(testo));
        rispondiDado(String(testo));
      }
      return;
    }
    if (!ascoltoVuoleRef.current || ascoltoParlaRef.current) return;
    // Solo frasi finite: niente commenti su mezze parole.
    if (testo && event?.isFinal) analizzaConversazione(String(testo));
  });
  useSpeechRecognitionEvent('error', (event: any) => {
    const codice = String(event?.error || '');
    if (domandaVuoleRef.current) {
      domandaVuoleRef.current = false;
      setAscoltoStato('Domanda a voce non riuscita: scrivila qui sotto, il dado risponde lo stesso!');
      return;
    }
    setAscoltoAttivo(false);
    if (!ascoltoVuoleRef.current) return;
    if (codice === 'not-allowed' || codice === 'service-not-allowed') {
      spegniAscolto('Permesso microfono negato: ascolto spento, il gioco continua senza.');
      return;
    }
    // Errori normali (silenzio, rete): riprova con calma.
    if (codice !== 'aborted') programmaRiavvioAscolto(2500);
  });
  async function chiediConsensoAscolto() {
    if (ascoltoVuoleRef.current) { spegniAscolto(); return; }
    Alert.alert(
      '🎙️ Il dado ascolta la conversazione?',
      'Solo se siete TUTTI d’accordo. Spia rossa sempre visibile, il dado commenta ogni tanto (mai offensivo).\n\nNessuna registrazione salvata. Con IA collegata, solo la frase del momento va al server IA; nessuna parola resta salvata. Spegnimento immediato col bottone rosso.',
      [
        { text: 'No, senza microfono', style: 'cancel' },
        {
          text: 'Sì, siamo tutti d’accordo',
          onPress: async () => {
            try {
              const permesso = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
              if (!permesso.granted) {
                setAscoltoStato('Permesso microfono negato: ascolto spento, il gioco continua senza.');
                Alert.alert('Microfono non permesso', 'Nessun problema: il dado continua a commentare la partita senza ascoltare.');
                return;
              }
              ascoltoVuoleRef.current = true;
              setDadoParlanteAttivo(true);
              setVoceComicaAttiva(true);
              // Primo commento solo dopo un po’: con molta calma.
              ascoltoUltimoCommentoRef.current = Date.now() - 20000;
              setAscoltoStato('🔴 Il dado sta ascoltando con calma. Commenta solo ogni tanto.');
              avviaAscoltoInterno();
              dadoDice('Va bene ragazzi, ascolto con calma e commento ogni tanto. Voi chiacchierate tranquilli!', '🎙️');
            } catch (e) {
              setAscoltoStato('Ascolto non disponibile su questo telefono: il gioco continua senza.');
            }
          },
        },
      ],
    );
  }

  // --- Parla col dado: domande scritte o a voce, risposte comiche ---
  function rispostaDelDado(domanda: string) {
    const q = normalizzaPerFiltro(domanda);
    const chi = selected || players[0];
    const nome = chi ? chi.name : 'Campione';
    const ordinati = [...players].sort((a, b) => puntiSerata(b) - puntiSerata(a));
    if (/(ciao|buongiorno|buonasera|ehi dado)/.test(q)) {
      return caso([
        `Ciao ${nome}! Io sono sveglissimo, la ruota pure. Chi paga il primo pegno?`,
        `Ehi ${nome}! Bello vederti. Io ho già preparato la corona buffa, non si sa mai!`,
      ]);
    }
    if (/(come stai|come va|tutto bene)/.test(q)) {
      return caso([
        'Io sto da dio: sei facce, zero pensieri, tanta voglia di pegni!',
        'Benissimo! Ho dormito nel bicchiere dei dadi e ho sognato coriandoli.',
      ]);
    }
    if (/(chi vince|chi sta vincendo|chi e primo|classifica)/.test(q)) {
      return ordinati.length && puntiSerata(ordinati[0]) > 0
        ? `Per ora vince ${ordinati[0].name} con ${puntiSerata(ordinati[0])} punti! Ma la ruota è pazza, può succedere di tutto.`
        : 'Per ora nessuno ha punti: è il momento perfetto per diventare leggenda, o pagare pegno ridendo!';
    }
    if (/(chi perde|chi paga|pegno|obbligo)/.test(q)) {
      const sfortunato = [...players].sort((a, b) => b.obblighiFatti - a.obblighiFatti)[0];
      return sfortunato && sfortunato.obblighiFatti > 0
        ? `Il re dei pegni finora è ${sfortunato.name}: ${sfortunato.obblighiFatti} obblighi fatti. Applausi e un bicchiere d’acqua!`
        : 'Ancora nessun pegno pagato: la ruota sta trattenendo il fiato. Chi sarà il primo?';
    }
    if (/(acqua|bere|shot|bicchiere)/.test(q)) {
      return campioneAcqua
        ? `Campione d’acqua: ${campioneAcqua.name} con ${campioneAcqua.water} bicchieri! E ricordate: massimo ${MAX_SHOT} shot, acqua e pausa per chi ha bevuto di più.`
        : `Acqua per tutti, ragazzi! Chi beve più acqua vince il trofeo, e gli shot restano massimo ${MAX_SHOT}.`;
    }
    if (/(barzelletta|battuta|fammi ridere|ridere)/.test(q)) {
      return caso([
        'Perché il dado non va mai in vacanza? Perché ha sempre sei facce da mostrare!',
        'Sapete perché la ruota ride? Perché gira, gira… e il pegno tocca sempre a qualcun altro!',
        `${nome}, tu sei così fortunato che anche la sfortuna ti chiede l’autografo!`,
      ]);
    }
    if (/(fortuna|sfortuna|vinco io|vincero)/.test(q)) {
      return caso([
        `${nome}, la fortuna ti sta guardando… ma io sono un dado, giro e cambio idea ogni secondo!`,
        'La fortuna aiuta gli audaci, e punisce chi fa finta di niente. Parola di dado!',
      ]);
    }
    if (/(amore|coppia|fidanzat)/.test(q)) {
      return 'In amore vince chi ride insieme. E se perdete, pagate pegno insieme: romantico, no?';
    }
    if (/(soldi|premium|prezzo|costa)/.test(q)) {
      return 'Premium costa 2,99 euro al mese dopo 3 giorni gratis, senza pubblicità. Io però resto gratis e comico per tutti!';
    }
    if (/(chi sei|come ti chiami|tuo nome)/.test(q)) {
      return `Io sono ${mascotte.nome}, il dado vivo di Paga Pegno! Occhi, bocca e battute sempre pronte.`;
    }
    if (/(grazie)/.test(q)) {
      return `Prego ${nome}! Per te questo e altro: anche un pegno in meno, forse. Forse.`;
    }
    return caso([
      `Bella domanda, ${nome}! La mia risposta da dado è: gira la ruota e scoprilo ridendo!`,
      `Mmm, ${nome}… ho consultato le mie sei facce: dicono di giocare ancora una partita!`,
      `Interessante! Io dico che stasera succede qualcosa di buffo. Occhi aperti, ${nome}!`,
      `Risposta ufficiale del dado: chi perde paga pegno, chi ride vince sempre.`,
    ]);
  }
  async function rispondiDado(domanda: string) {
    const pulita = domanda.trim();
    if (!pulita) { Alert.alert('Fai una domanda', 'Scrivi una domanda per il dado, oppure chiedila a voce.'); return; }
    const locale = rispostaDelDado(pulita);
    if (iaDadoAttiva && iaSupabaseUrl.trim() && iaChiavePubblica.trim()) {
      setRispostaDado('Il dado sta pensando una battuta nuova…');
    }
    const ia = await chiediIaDado('domanda', pulita);
    const risposta = ia || locale;
    setRispostaDado(risposta);
    dadoDice(risposta, ia ? '🤖' : '💬');
    lanciaEmojiVolante('💬');
  }
  async function chiediDadoAVoce() {
    if (ascoltoVuoleRef.current) {
      Alert.alert('Ascolto già acceso', 'Spegni prima l’ascolto della conversazione col bottone rosso, poi chiedi al dado.');
      return;
    }
    Alert.alert(
      '🎙️ Parla col dado?',
      'Microfono solo per la tua domanda, poi si spegne. Nessuna registrazione salvata. Con IA collegata, solo la domanda trascritta va al server IA.',
      [
        { text: 'No, scrivo la domanda', style: 'cancel' },
        {
          text: 'Sì, accendi il microfono',
          onPress: async () => {
            try {
              const permesso = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
              if (!permesso.granted) {
                Alert.alert('Microfono non permesso', 'Nessun problema: scrivi la domanda qui sotto e il dado risponde lo stesso.');
                return;
              }
              domandaVuoleRef.current = true;
              setDadoParlanteAttivo(true);
              setVoceComicaAttiva(true);
              setAscoltoStato('🎙️ Ti ascolto: fai la domanda al dado!');
              ExpoSpeechRecognitionModule.start({
                lang: linguaDi(appLanguage).locale,
                interimResults: false, continuous: false, maxAlternatives: 1,
              });
            } catch (e) {
              domandaVuoleRef.current = false;
              setAscoltoStato('Domanda a voce non disponibile: scrivila qui sotto!');
            }
          },
        },
      ],
    );
  }

  // --- Storia della serata raccontata dal dado ---
  function raccontaStoriaSerata() {
    if (!players.length) { dadoDice('La storia è vuota: aggiungi i giocatori e poi racconto tutto!', '📖'); return; }
    const ordinati = [...players].sort((a, b) => puntiSerata(b) - puntiSerata(a));
    const primo = ordinati[0];
    const ultimo = ordinati[ordinati.length - 1];
    const rePegni = [...players].sort((a, b) => b.obblighiFatti - a.obblighiFatti)[0];
    const pezzi = [
      `Storia della serata di Paga Pegno! Eravamo in ${players.length}: ${players.map((pl) => pl.name).join(', ')}.`,
      puntiSerata(primo) > 0
        ? `Il campione finora è ${primo.name} con ${puntiSerata(primo)} punti e ${primo.wins} vittorie: corona in testa e sorriso da leggenda!`
        : 'Ancora nessun punto: la leggenda deve ancora iniziare, e la ruota non vede l’ora!',
      rePegni.obblighiFatti > 0
        ? `Il re dei pegni è ${rePegni.name}: ${rePegni.obblighiFatti} obblighi pagati con onore e risate.`
        : 'Nessun pegno pagato finora: incredibile, la ruota è quasi delusa!',
      campioneAcqua
        ? `Campione d’acqua: ${campioneAcqua.name} con ${campioneAcqua.water} bicchieri. Eroe dell’idratazione!`
        : 'Trofeo acqua ancora senza padrone: chi beve il primo bicchiere entra nella storia!',
      reShot
        ? `Re degli shot: ${reShot.name} con ${reShot.shots} su ${MAX_SHOT}. Premio: acqua, pausa e applausi, mai altri shot!`
        : 'Nessuno ha bevuto shot: serata pulita, il dado approva!',
      players.length > 1 && ultimo.id !== primo.id
        ? `E ${ultimo.name}? Ultimo per ora, ma con la faccia di chi sta preparando la rimonta più buffa della storia!`
        : 'Fine della storia… per ora. La prossima pagina la scrive la ruota!',
      'Morale della serata: chi perde paga pegno, chi ride vince sempre!',
    ];
    const storia = pezzi.join(' ');
    setStoriaSerata(storia);
    dadoDice(storia, '📖');
    festa();
  }

  // --- Voci del dado a scelta ---
  function scegliVoceDado(v: VoceDado) {
    setVoceDadoId(v.id);
    voceDadoSceltaId = v.id;
    setDadoParlanteAttivo(true);
    setVoceComicaAttiva(true);
    const chi = selected || players[0];
    dadoDice(
      `Ciao ${chi ? chi.name : 'campione'}! Ora parlo con la voce ${v.nome.toLowerCase()}. Ti piace? Dai, giochiamo: chi perde paga pegno!`,
      v.emoji,
    );
  }

  // --- Dado geloso: notifiche locali comiche se non giocate ---
  function dadoGelosoDice(motivo: 'ritorno' | 'inattivo' | 'prova') {
    const chi = selected || players[0];
    const nome = chi ? chi.name : 'Campione';
    const frase = motivo === 'ritorno'
      ? caso([
        `Ehi ${nome}, finalmente! Il dado era geloso: mi hai lasciato solo con la ruota!`,
        `${nome}, sei tornato! Ho contato i coriandoli due volte per la noia. Giochiamo?`,
      ])
      : caso([
        `${nome}, dove siete finiti? Il dado è geloso: la ruota si annoia senza di voi!`,
        `Toc toc ${nome}! Sono il dado: mi mancate, e mi manca pure vedere qualcuno pagare pegno!`,
        `${nome}, il dado vi chiama: una partitina veloce e passa la gelosia!`,
      ]);
    aggiungiNotifica('🎲 Il dado è geloso!', frase, 'info');
    dadoDice(frase, '🥺');
  }
  // Al ritorno nell'app dopo più di 12 ore: il dado geloso vi chiama
  // con una notifica locale comica (push vere con server/account).
  useEffect(() => {
    if (!storageReady || !dadoGelosoAttivo || !ultimaAttivitaDado) return;
    if (Date.now() - ultimaAttivitaDado > 12 * 60 * 60 * 1000) {
      dadoGelosoDice('ritorno');
    }
    setUltimaAttivitaDado(Date.now());
    ultimaAttivitaRef.current = Date.now();
    // Solo all'avvio, dopo il caricamento dei dati salvati.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageReady]);
  // Mentre l'app è aperta: se nessuno tocca niente per 10 minuti, il
  // dado geloso chiama una volta, senza disturbare di continuo.
  useEffect(() => {
    const tick = setInterval(() => {
      // Aggiorna (e quindi salva) al massimo ogni 5 minuti, non ogni minuto.
      setUltimaAttivitaDado((prev) => (ultimaAttivitaRef.current - prev > 5 * 60 * 1000
        ? ultimaAttivitaRef.current : prev));
      if (!dadoGelosoAttivo || !dadoParlanteAttivo) return;
      const fermoDa = Date.now() - ultimaAttivitaRef.current;
      if (fermoDa > 10 * 60 * 1000 && Date.now() - gelosoAvvisatoRef.current > 30 * 60 * 1000) {
        gelosoAvvisatoRef.current = Date.now();
        dadoGelosoDice('inattivo');
      }
    }, 60 * 1000);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dadoGelosoAttivo, dadoParlanteAttivo, players, selectedId]);

  // --- 1) Voce comica che prende in giro col nome (mai offensiva) ---
  function voceComica(nome: string, tipo: 'perde' | 'paga' | 'fatto' | 'vince', extra = '') {
    const modelli = tipo === 'perde' ? FRASI_PERDE
      : tipo === 'paga' ? FRASI_PAGA
        : tipo === 'fatto' ? FRASI_FATTO : FRASI_VINCE;
    const frase = fraseComica(modelli, nome);
    setMessaggio(frase);
    const faccia = tipo === 'vince' ? '🏆' : tipo === 'fatto' ? '🎉' : '😂';
    // Il dado parla: fumetto + voce chiara, con l'obbligo se c'è.
    dadoDice(extra ? `${frase} ${extra}` : frase, faccia, tipo === 'paga');
    if (!dadoParlanteAttivo && voceComicaAttiva) parla(extra ? `${frase} ${extra}` : frase);
    else if (!voceComicaAttiva && extra) parla(extra);
    return frase;
  }

  function vittoria(p?: Player) {
    if (!p) return;
    aggiorna(p.id, {
      wins: p.wins + 1,
      stagioneVittorie: (p.stagioneVittorie || 0) + 1,
    });
    festa();
    voceComica(p.name, 'vince');
    suono('vittoria');
  }

  // --- 2) Città contro città: punti locali su questo telefono ---
  const classificaCitta = useMemo(() => {
    const mappa = new Map<string, {
      citta: string; giocatori: Player[]; punti: number;
      vittorie: number; obblighi: number; acqua: number;
    }>();
    players.forEach((pl) => {
      const citta = (pl.city || '').trim() || 'Senza città';
      const chiave = citta.toLowerCase();
      const riga = mappa.get(chiave) || {
        citta, giocatori: [], punti: 0, vittorie: 0, obblighi: 0, acqua: 0,
      };
      riga.giocatori.push(pl);
      // Punti città = punti serata dei suoi giocatori. Mai punti per bere.
      riga.punti += puntiSerata(pl);
      riga.vittorie += pl.wins;
      riga.obblighi += pl.obblighiFatti;
      riga.acqua += pl.water;
      mappa.set(chiave, riga);
    });
    return Array.from(mappa.values()).sort((a, b) => b.punti - a.punti);
  }, [players]);

  function scegliCitta(pl: Player, citta: string) {
    aggiorna(pl.id, { city: citta.trim().slice(0, 40) });
    if (citta.trim()) parla(`${pl.name} gioca per ${citta.trim()}! Città contro città!`);
  }

  // --- 3) Obbligo segreto: uno lo vede, gli altri indovinano ---
  const secretKnower = players.find((pl) => pl.id === secretKnowerId) || selected || players[0];
  const secretGuesser = players.find((pl) => pl.id === secretGuesserId)
    || players.find((pl) => pl.id !== secretKnower?.id) || players[0];

  function pescaObbligoSegreto() {
    if (players.length < 2) {
      Alert.alert('Servono 2 giocatori', 'Uno vede l’obbligo segreto, un altro indovina.');
      return;
    }
    const segreto = caso(obblighiAttivi);
    const altre = mescola(obblighiAttivi.filter((o) => o !== segreto)).slice(0, 3);
    setSecretObbligo(segreto);
    setSecretOptions(mescola([segreto, ...altre]));
    setSecretShown(false);
    setSecretRevealed(false);
    setSecretResult('');
    if (!secretKnowerId && selected) setSecretKnowerId(selected.id);
    parla('Obbligo segreto pescato! Solo chi lo sa può guardarlo, gli altri non sbirciano!');
  }

  function indovinaObbligoSegreto(scelta: string) {
    if (!secretObbligo || secretRevealed || !secretGuesser) return;
    setSecretRevealed(true);
    setSecretShown(true);
    if (scelta === secretObbligo) {
      setSecretScore((prev) => ({
        ...prev, [secretGuesser.id]: (prev[secretGuesser.id] || 0) + 1,
      }));
      setPlayers((prev) => prev.map((pl) => (pl.id === secretGuesser.id
        ? { ...pl, stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.obbligoSegreto }
        : pl)));
      setSecretResult(
        `🎉 Indovinato! ${secretGuesser.name} prende +${PUNTI.obbligoSegreto} punti Lega. ` +
        `L’obbligo segreto di ${secretKnower?.name || ''} era: ${secretObbligo}`,
      );
      voceComica(secretGuesser.name, 'vince', 'Hai indovinato l’obbligo segreto!');
      festa();
    } else {
      setSecretResult(
        `😂 Sbagliato! L’obbligo segreto di ${secretKnower?.name || ''} era: ${secretObbligo}`,
      );
      voceComica(secretGuesser.name, 'perde', 'Obbligo segreto non indovinato!');
    }
  }

  // --- 4) Ruota della vergogna: corona buffa, condivisione a scelta ---
  const vergognaPlayer = players.find((pl) => pl.id === vergognaId)
    || players.find((pl) => pl.id === obbligoPerId) || selected || players[0];

  function giraRuotaVergogna(chi?: Player) {
    if (vergognaSpinning || !players.length) return;
    setVergognaSpinning(true);
    parla('Ruota della vergogna! Chi sarà incoronato?');
    let giri = 0;
    const timer = setInterval(() => {
      giri++;
      const aCaso = caso(players);
      setVergognaId(aCaso.id);
      setVergognaCorona(caso(CORONE_BUFFI));
      if (giri >= 14) {
        clearInterval(timer);
        const perdente = chi || aCaso;
        const titolo = caso(TITOLI_VERGOGNA);
        setVergognaId(perdente.id);
        setVergognaCorona(caso(CORONE_BUFFI));
        setVergognaTitolo(titolo);
        setVergognaSpinning(false);
        setSelectedId(perdente.id);
        voceComica(perdente.name, 'perde', `${titolo}! Corona buffa in testa!`);
        festa();
      }
    }, 130);
  }

  async function condividiSchedaVergogna() {
    if (!vergognaPlayer) return;
    const testo = `${vergognaCorona} ${vergognaPlayer.name} è stato incoronato su Paga Pegno!: ` +
      `${vergognaTitolo || caso(TITOLI_VERGOGNA)}! ` +
      `${vergognaPlayer.city ? `Città: ${vergognaPlayer.city}. ` : ''}` +
      'Chi perde paga pegno! 😂 #PagaPegno #RuotaDellaVergogna';
    // Consenso chiaro: scheda condivisa solo se il giocatore vuole.
    Alert.alert(
      'Condividere la scheda?',
      `Solo se ${vergognaPlayer.name} vuole: la scheda buffa viene condivisa dove scegli tu. ` +
        'Nessuna foto viene scattata o inviata dall’app. Se dici no, resta solo qui.',
      [
        { text: 'No, resta qui', style: 'cancel' },
        {
          text: 'Sì, condividi',
          onPress: async () => {
            try { await Share.share({ title: 'Paga Pegno! Ruota della vergogna', message: testo }); }
            catch (e) { Alert.alert('Scheda pronta da copiare', testo); }
          },
        },
      ],
    );
  }

  // --- 5) Serata a tema automatica ---
  const serataAuto = SERATE_AUTO.find((x) => x.id === serataAutoId) || null;

  function creaSerataAutomatica() {
    const scelta = caso(SERATE_AUTO);
    setSerataAutoId(scelta.id);
    // Applica subito il pacchetto obblighi/quiz collegato alla serata.
    setThemeId(scelta.temaId);
    setQuizIdx(0);
    setQuizFeedback('');
    setMessaggio(`${scelta.emoji} ${scelta.nome}: ${scelta.descrizione}`);
    parla(
      `Serata a tema automatica: ${scelta.nome}! ${scelta.descrizione} ` +
      `Giochi consigliati: ${scelta.giochi.map((g) => g.nome).join(', ')}. ${scelta.musica}`,
    );
    festa();
  }

  function ritmoSerata() {
    if (!serataAuto) return;
    parla(`${serataAuto.ritmo} ${serataAuto.ritmo}`);
    festa();
    lanciaEmojiVolante(serataAuto.emoji);
    setTimeout(() => lanciaEmojiVolante('🎵'), 300);
    setTimeout(() => lanciaEmojiVolante('🎉'), 600);
  }


  // --- 1) Mascotte buffa che parla, ride e commenta la partita ---
  const mascotte = MASCOTTE.find((m) => m.id === mascotId) || MASCOTTE[0];
  function mascotteDice(testo: string, faccia = '😂') {
    setMascotMsg(testo);
    setMascotFace(faccia);
    parla(`${mascotte.nome} dice: ${testo}`);
  }
  function scegliMascotte(m: Mascotte) {
    setMascotId(m.id);
    const saluto = `Ciao a tutti, io sono ${m.nome}! ${m.carattere}. Chi perde paga pegno!`;
    setMascotMsg(saluto);
    setMascotFace('🎉');
    parla(saluto);
    festa();
  }
  function mascotteRide() {
    mascotteDice(caso(RISATE_MASCOTTE), '🤣');
    lanciaEmojiVolante('😂');
    setTimeout(() => lanciaEmojiVolante(mascotte.emoji), 250);
    setTimeout(() => lanciaEmojiVolante('🎉'), 500);
  }
  function mascotteCommenta() {
    if (!players.length) { mascotteDice(caso(FRASI_MASCOTTE)); return; }
    const ordinati = [...players].sort((a, b) => puntiSerata(b) - puntiSerata(a));
    const primo = ordinati[0];
    const ultimo = ordinati[ordinati.length - 1];
    const pezzi = [
      `Commento in diretta: ${primo.name} è primo con ${puntiSerata(primo)} punti!`,
    ];
    if (ultimo && ultimo.id !== primo.id) {
      pezzi.push(`${ultimo.name}, la ruota ti guarda già con amore… e con un pegno pronto!`);
    }
    if (campioneAcqua) pezzi.push(`Campione d’acqua: ${campioneAcqua.name}, eroe dell’idratazione!`);
    if (reShot) pezzi.push(`Re degli shot: ${reShot.name}, corona in testa e ora acqua e pausa!`);
    if (!campioneAcqua && !reShot) pezzi.push('Ancora nessun trofeo: chi sarà il primo eroe della serata?');
    mascotteDice(pezzi.join(' '), '🎙️');
    festa();
  }

  // --- 2) Verità o Obbligo estrema: livelli sicuri ---
  const livelloEstremo = LIVELLI_ESTREMI.find((l) => l.id === extremeLevelId) || LIVELLI_ESTREMI[0];
  function pescaEstrema(kind: 'verita' | 'obbligo') {
    const chi = selected || players[0];
    if (!chi) return;
    const testo = caso(kind === 'verita' ? livelloEstremo.verita : livelloEstremo.obblighi);
    setExtremeKind(kind);
    setExtremeText(testo);
    setMascotMsg(`${livelloEstremo.emoji} ${livelloEstremo.nome} per ${chi.name}: ${testo}`);
    setMascotFace(livelloEstremo.id === 'follissimo' ? '🚀' : '🤪');
    parla(`${chi.name}, ${kind === 'verita' ? 'verità' : 'obbligo'} ${livelloEstremo.nome}! ${testo}`);
    if (livelloEstremo.id !== 'leggero') festa();
  }
  function completaEstrema() {
    const chi = selected || players[0];
    if (!chi || !extremeText) return;
    setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
      ? {
        ...pl,
        stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + livelloEstremo.punti,
        obblighiFatti: extremeKind === 'obbligo' ? pl.obblighiFatti + 1 : pl.obblighiFatti,
        stagioneObblighi: extremeKind === 'obbligo'
          ? (pl.stagioneObblighi || 0) + 1 : (pl.stagioneObblighi || 0),
      }
      : pl)));
    setExtremeText('');
    setExtremeKind('');
    mascotteDice(
      `${chi.name} ha superato il livello ${livelloEstremo.nome}! Più ${livelloEstremo.punti} punti Lega!`, '🏆');
    festa();
  }

  // --- 3) Classifica famiglie ---
  const classificaFamiglie = (() => {
    const mappa = new Map<string, {
      famiglia: string; giocatori: Player[]; punti: number; puntiStagione: number;
      vittorie: number; obblighi: number; acqua: number;
    }>();
    players.forEach((pl) => {
      const famiglia = (pl.family || '').trim() || 'Senza famiglia';
      const chiave = famiglia.toLowerCase();
      const riga = mappa.get(chiave) || {
        famiglia, giocatori: [], punti: 0, puntiStagione: 0, vittorie: 0, obblighi: 0, acqua: 0,
      };
      riga.giocatori.push(pl);
      // Punti famiglia = punti serata dei suoi giocatori. Mai per bere.
      riga.punti += puntiSerata(pl);
      riga.puntiStagione += puntiStagione(pl);
      riga.vittorie += pl.wins;
      riga.obblighi += pl.obblighiFatti;
      riga.acqua += pl.water;
      mappa.set(chiave, riga);
    });
    return Array.from(mappa.values()).sort((a, b) => b.punti - a.punti);
  })();
  function scegliFamiglia(pl: Player, famiglia: string) {
    aggiorna(pl.id, { family: famiglia.trim().slice(0, 40) });
    if (famiglia.trim()) {
      mascotteDice(`${pl.name} gioca per ${famiglia.trim()}! Famiglia contro famiglia!`, '🏠');
    }
  }

  // --- 4) Obbligo del giorno mondiale: stesso per tutti oggi ---
  const obbligoMondoOggi = obbligoMondoDelGiorno(premiumNow);
  function completaObbligoMondiale() {
    const chi = selected || players[0];
    if (!chi) return;
    if (worldDone[chi.id] === oggiKey) {
      Alert.alert('Già fatto oggi 🌍',
        `${chi.name} ha già completato l’obbligo del giorno mondiale di oggi. Domani ce n’è uno nuovo, uguale per tutto il mondo!`);
      return;
    }
    setWorldDone((prev) => ({ ...prev, [chi.id]: oggiKey }));
    setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
      ? {
        ...pl,
        stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.obbligoMondiale,
        obblighiFatti: pl.obblighiFatti + 1,
        stagioneObblighi: (pl.stagioneObblighi || 0) + 1,
      }
      : pl)));
    aggiungiNotifica('🌍 Obbligo mondiale fatto!',
      `${chi.name}: +${PUNTI.obbligoMondiale} punti Lega. Oggi tutto il mondo ha fatto lo stesso obbligo!`, 'info');
    mascotteDice(
      `Obbligo del giorno mondiale fatto, ${chi.name}! Più ${PUNTI.obbligoMondiale} punti Lega! Il mondo intero ti applaude!`, '🌍');
    festa();
  }
  async function condividiObbligoMondiale() {
    const testo = `🌍 Obbligo del giorno mondiale su Paga Pegno! Oggi, ${formattaGiorno(premiumNow)}, ` +
      `tutto il mondo fa lo stesso obbligo: ${obbligoMondoOggi}. Fallo anche tu! #PagaPegno #ObbligoMondiale`;
    try { await Share.share({ message: testo, title: 'Obbligo del giorno mondiale' }); }
    catch (e) { Alert.alert('Obbligo mondiale pronto da copiare', testo); }
  }

  // --- 5) Modalità senza telefono: telefono in mezzo, parla l'app ---
  const noPhonePlayer = players.length ? players[noPhoneTurn % players.length] : null;
  function annunciaTurnoSenzaTelefono(indice: number, conObbligo = true) {
    if (!players.length) return;
    const chi = players[indice % players.length];
    setNoPhoneTurn(indice % players.length);
    setSelectedId(chi.id);
    const testo = conObbligo ? caso(obblighiAttivi) : '';
    setNoPhoneText(testo);
    setMascotMsg(testo ? `Tocca a ${chi.name}: ${testo}` : `Tocca a ${chi.name}!`);
    setMascotFace('📵');
    parla(
      `Modalità senza telefono. Tocca a ${chi.name}! ` +
      (testo ? `Il tuo obbligo è: ${testo}. Quando hai fatto, toccate il bottone verde grande.` : ''),
    );
  }
  function avviaSenzaTelefono() {
    if (!players.length) return;
    setNoPhoneStarted(true);
    parla(
      `Modalità senza telefono! Mettete il telefono in mezzo al tavolo, schermo in su. ` +
      `Io, ${mascotte.nome}, parlo a voce: voi giocate guardandovi negli occhi, non lo schermo!`,
    );
    setTimeout(() => annunciaTurnoSenzaTelefono(noPhoneTurn), 2500);
  }
  function fattoSenzaTelefono() {
    const chi = noPhonePlayer;
    if (chi && noPhoneText) {
      setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
        ? { ...pl, obblighiFatti: pl.obblighiFatti + 1, stagioneObblighi: (pl.stagioneObblighi || 0) + 1 }
        : pl)));
    }
    festa();
    annunciaTurnoSenzaTelefono(noPhoneTurn + 1);
  }

  // --- 1) Modalità coppia: romantica, divertente, dolce e sicura ---
  const coppiaA = players.find((pl) => pl.id === coupleAId) || players[0] || null;
  const coppiaB = players.find((pl) => pl.id === coupleBId)
    || players.find((pl) => pl.id !== coppiaA?.id) || null;
  function pescaCoppia(kind: 'verita' | 'obbligo') {
    if (!coppiaA || !coppiaB) {
      Alert.alert('Servono due giocatori', 'Aggiungi almeno due giocatori in Serata per la modalità coppia.');
      return;
    }
    const testo = caso(kind === 'verita' ? VERITA_COPPIA : OBBLIGHI_COPPIA);
    setCoupleKind(kind);
    setCoupleText(testo);
    setMascotMsg(`💕 ${coppiaA.name} e ${coppiaB.name}: ${testo}`);
    setMascotFace('💕');
    parla(`Modalità coppia! ${coppiaA.name} e ${coppiaB.name}, ${kind === 'verita' ? 'verità dolce' : 'obbligo dolce'}: ${testo}`);
    lanciaEmojiVolante('💕');
    setTimeout(() => lanciaEmojiVolante('❤️'), 300);
  }
  function completaCoppia() {
    if (!coppiaA || !coppiaB || !coupleText) return;
    const ids = [coppiaA.id, coppiaB.id];
    setPlayers((prev) => prev.map((pl) => (ids.includes(pl.id)
      ? {
        ...pl,
        stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.coppia,
        obblighiFatti: coupleKind === 'obbligo' ? pl.obblighiFatti + 1 : pl.obblighiFatti,
        stagioneObblighi: coupleKind === 'obbligo'
          ? (pl.stagioneObblighi || 0) + 1 : (pl.stagioneObblighi || 0),
      }
      : pl)));
    setCoupleText('');
    setCoupleKind('');
    mascotteDice(
      `${coppiaA.name} e ${coppiaB.name}, che coppia! Più ${PUNTI.coppia} punti Lega a testa!`, '💕');
    festa();
  }

  // --- 2) Ruota premi giornaliera: una volta al giorno ---
  const ruotaPremiFattaOggi = wheelReward.lastDay === oggiKey;
  function giraRuotaPremi() {
    const chi = selected || players[0];
    if (!chi) return;
    if (ruotaPremiFattaOggi || wheelPrizeSpinning) {
      Alert.alert('Già girata oggi 🎁',
        `La ruota premi si gira una volta al giorno. Oggi ha vinto ${wheelReward.playerName || 'qualcuno'}: ${wheelReward.prizeName}. Torna domani!`);
      return;
    }
    setWheelPrizeSpinning(true);
    setWheelPrizeMsg('🎡 La ruota premi gira…');
    parla('Ruota premi giornaliera! Gira, gira, gira…');
    lanciaEmojiVolante('🎁');
    setTimeout(() => {
      const premio = caso(PREMI_RUOTA);
      const ora = Date.now();
      const scadenza = ora + 24 * 60 * 60 * 1000;
      setWheelReward((prev) => ({
        ...prev,
        lastDay: chiaveGiorno(ora),
        prizeId: premio.id,
        prizeName: premio.nome,
        playerName: chi.name,
        tempDiceId: premio.tipo === 'dado' && premio.stileId ? premio.stileId : prev.tempDiceId,
        tempDiceUntil: premio.tipo === 'dado' ? scadenza : prev.tempDiceUntil,
        tempBgId: premio.tipo === 'sfondo' && premio.stileId ? premio.stileId : prev.tempBgId,
        tempBgUntil: premio.tipo === 'sfondo' ? scadenza : prev.tempBgUntil,
        spins: (prev.spins || 0) + 1,
      }));
      if (premio.tipo === 'punti' && premio.punti) {
        const punti = premio.punti;
        setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
          ? { ...pl, stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + punti } : pl)));
      }
      if (premio.tipo === 'dado' && premio.stileId) setDiceStyleId(premio.stileId);
      if (premio.tipo === 'sfondo' && premio.stileId) setBackgroundId(premio.stileId);
      setWheelPrizeMsg(`${premio.emoji} ${chi.name} ha vinto: ${premio.nome}!`);
      setWheelPrizeSpinning(false);
      aggiungiNotifica('🎁 Ruota premi giornaliera',
        `${chi.name} ha vinto ${premio.nome}. Domani si gira di nuovo!`, 'info');
      mascotteDice(`Ruota premi! ${chi.name} ha vinto ${premio.nome}!`, '🎁');
      festa();
    }, 1300);
  }

  // --- 3) Sfida 1 contro 1 mondiale stessa lingua ---
  const duelloA = players.find((pl) => pl.id === duelAId) || players[0] || null;
  const duelloB = players.find((pl) => pl.id === duelBId)
    || players.find((pl) => pl.id !== duelloA?.id) || null;
  function avviaDuello() {
    if (!duelloA || !duelloB) {
      Alert.alert('Servono due giocatori', 'Per la sfida 1 contro 1 servono due giocatori presenti, oppure un amico da invitare.');
      return;
    }
    const sfida = caso(SFIDE_1VS1);
    setDuelText(sfida);
    setDuelScore([0, 0]);
    setDuelWinner('');
    setMascotMsg(`⚔️ ${duelloA.name} contro ${duelloB.name}: ${sfida}`);
    setMascotFace('⚔️');
    parla(
      `Sfida uno contro uno! ${duelloA.name} contro ${duelloB.name}, stessa lingua ${linguaDi(appLanguage).nome}. ${sfida}. ` +
      'Primo a tre round vince la sfida!');
    festa();
  }
  function nuovaSfidaDuello() {
    if (!duelloA || !duelloB || duelWinner) return;
    const sfida = caso(SFIDE_1VS1);
    setDuelText(sfida);
    parla(`Nuovo round! ${sfida}`);
  }
  function puntoDuello(lato: 0 | 1) {
    if (!duelloA || !duelloB || !duelText || duelWinner) return;
    const nuovo: [number, number] = [duelScore[0], duelScore[1]];
    nuovo[lato] += 1;
    setDuelScore(nuovo);
    const vincitoreRound = lato === 0 ? duelloA : duelloB;
    if (nuovo[lato] >= 3) {
      setDuelWinner(vincitoreRound.name);
      setPlayers((prev) => prev.map((pl) => (pl.id === vincitoreRound.id
        ? {
          ...pl,
          wins: pl.wins + 1,
          stagioneVittorie: (pl.stagioneVittorie || 0) + 1,
          stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.sfida1vs1,
        }
        : pl)));
      aggiungiNotifica('⚔️ Sfida 1 contro 1 vinta!',
        `${vincitoreRound.name} vince ${nuovo[0]} a ${nuovo[1]}: +${PUNTI.sfida1vs1} punti Lega.`, 'sfida');
      mascotteDice(
        `${vincitoreRound.name} vince la sfida uno contro uno, ${nuovo[0]} a ${nuovo[1]}! Più ${PUNTI.sfida1vs1} punti Lega!`, '🏆');
      festa();
    } else {
      parla(`Round a ${vincitoreRound.name}! Punteggio ${nuovo[0]} a ${nuovo[1]}.`);
      setTimeout(nuovaSfidaDuello, 900);
    }
  }

  // --- 4) Compleanno speciale: festeggiato, torta e obblighi per gli altri ---
  const festeggiato = players.find((pl) => pl.id === birthdayId) || selected || players[0] || null;
  function celebraCompleanno() {
    if (!festeggiato) return;
    setBirthdayId(festeggiato.id);
    setMascotMsg(`🎂 Tanti auguri ${festeggiato.name}! Oggi sei tu la star della festa!`);
    setMascotFace('🎂');
    parla(`Tanti auguri a te, tanti auguri ${festeggiato.name}! Soffia sulle candeline e fai un desiderio!`);
    festa();
    lanciaEmojiVolante('🎂');
    setTimeout(() => lanciaEmojiVolante('🎉'), 250);
    setTimeout(() => lanciaEmojiVolante('🎈'), 500);
    setTimeout(() => lanciaEmojiVolante('🥳'), 750);
  }
  function pescaObbligoCompleanno() {
    if (!festeggiato) return;
    const altri = players.filter((pl) => pl.id !== festeggiato.id);
    const chi = selected && selected.id !== festeggiato.id ? selected : (altri[0] || festeggiato);
    const testo = caso(OBBLIGHI_COMPLEANNO).replace(/\{nome\}/g, festeggiato.name);
    setBirthdayText(`${chi.name}: ${testo}`);
    setSelectedId(chi.id);
    parla(`Obbligo di compleanno per ${chi.name}: ${testo}`);
    lanciaEmojiVolante('🎂');
  }
  function completaCompleanno() {
    const chi = selected || players[0];
    if (!chi || !birthdayText) return;
    setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
      ? {
        ...pl,
        stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.compleanno,
        obblighiFatti: pl.obblighiFatti + 1,
        stagioneObblighi: (pl.stagioneObblighi || 0) + 1,
      }
      : pl)));
    setBirthdayText('');
    mascotteDice(
      `${chi.name} ha festeggiato alla grande! Più ${PUNTI.compleanno} punti Lega e tanti auguri a ${festeggiato?.name || 'festeggiato'}!`, '🎂');
    festa();
  }

  // --- 5) Bambini e famiglia: modalità sicura, zero alcol ---
  function cambiaModalitaBambini(attiva: boolean) {
    setKidsMode(attiva);
    if (attiva) {
      // Zero alcol in tutta l'app finché la modalità bambini è attiva.
      setAlcoholMode(false);
      setKidsText('');
      mascotteDice('Modalità bambini e famiglia attiva! Zero alcol, obblighi dolci e quiz facili per tutti!', '🧸');
    } else {
      setKidsText('');
      parla('Modalità bambini e famiglia spenta.');
    }
  }
  function pescaBambini(kind: 'verita' | 'obbligo') {
    const chi = selected || players[0];
    if (!chi) return;
    if (!kidsMode) cambiaModalitaBambini(true);
    const testo = caso(kind === 'verita' ? VERITA_BAMBINI : OBBLIGHI_BAMBINI);
    setKidsKind(kind);
    setKidsText(testo);
    setMascotMsg(`🧸 ${chi.name}: ${testo}`);
    setMascotFace('🧸');
    parla(`${chi.name}, ${kind === 'verita' ? 'domanda dolce' : 'obbligo dolce'}: ${testo}`);
    lanciaEmojiVolante('🌈');
  }
  function completaBambini() {
    const chi = selected || players[0];
    if (!chi || !kidsText) return;
    setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
      ? {
        ...pl,
        stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.bambini,
        obblighiFatti: kidsKind === 'obbligo' ? pl.obblighiFatti + 1 : pl.obblighiFatti,
        stagioneObblighi: kidsKind === 'obbligo'
          ? (pl.stagioneObblighi || 0) + 1 : (pl.stagioneObblighi || 0),
      }
      : pl)));
    setKidsText('');
    setKidsKind('');
    mascotteDice(`Bravo ${chi.name}! Più ${PUNTI.bambini} punti Lega!`, '⭐');
    festa();
  }


  // --- 2) Bar/pub: tavolo contro tavolo ---
  function sfidaBar() {
    const testo = caso(SFIDE_BAR);
    setBarText(testo); setBarWinner('');
    mascotteDice(`Sfida bar! ${barNameA} contro ${barNameB}: ${testo}`, '🍻');
    suono('ruota');
  }
  function vinceTavoloBar(quale: 0 | 1) {
    const nome = quale === 0 ? barNameA : barNameB;
    const nuovo: [number, number] = quale === 0 ? [barScore[0] + 1, barScore[1]] : [barScore[0], barScore[1] + 1];
    setBarScore(nuovo);
    if (nuovo[quale] >= 5) {
      setBarWinner(nome);
      // Punti Lega ai giocatori del locale vincente (se dichiarati), mai per bere.
      setPlayers((prev) => prev.map((pl) => (pl.locale && pl.locale.toLowerCase() === nome.toLowerCase()
        ? { ...pl, stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.bar } : pl)));
      mascotteDice(`${nome} vince la serata bar ${nuovo[0]} a ${nuovo[1]}! Corona del locale!`, '👑');
      festa(); suono('vittoria');
    } else {
      mascotteDice(`Punto a ${nome}! Ora ${nuovo[0]} a ${nuovo[1]}. Primo a 5 vince la serata!`, '🍻');
      setBarText('');
    }
  }
  // --- 4) Viaggio: giochi rapidi solo a voce ---
  function sfidaViaggio() {
    const chi = players[travelTurn % Math.max(players.length, 1)];
    const testo = caso(SFIDE_VIAGGIO);
    setTravelText(testo);
    mascotteDice(`Viaggio! Tocca a ${chi ? chi.name : 'voi'}: ${testo}`, '🚗');
  }
  function vinceViaggio() {
    const chi = players[travelTurn % Math.max(players.length, 1)];
    if (!chi || !travelText) return;
    setTravelScore((prev) => ({ ...prev, [chi.id]: (prev[chi.id] || 0) + 1 }));
    setPlayers((prev) => prev.map((pl) => (pl.id === chi.id
      ? { ...pl, stagionePuntiExtra: (pl.stagionePuntiExtra || 0) + PUNTI.viaggio } : pl)));
    mascotteDice(`Bravo ${chi.name}! Più ${PUNTI.viaggio} punti Lega. Prossimo turno!`, '🚗');
    setTravelText(''); setTravelTurn((t) => t + 1); festa();
  }
  function passaViaggio() {
    setTravelText(''); setTravelTurn((t) => t + 1);
    parla('Turno passato, prossimo giocatore!');
  }
  function torneoVinto(p: Player, settimanale = false) {
    // Bonus stagione per il campione (oltre alle vittorie delle sfide).
    // Settimanale Lega: anche punti extra. Mai punti per bere.
    setPlayers((prev) => prev.map((x) => (x.id === p.id
      ? {
        ...x,
        stagioneTornei: (x.stagioneTornei || 0) + 1,
        stagionePuntiExtra: (x.stagionePuntiExtra || 0)
          + (settimanale ? PUNTI.torneoSettimanale : 0),
      }
      : x)));
  }

  function aggiungiGiocatore() {
    const name = newName.trim();
    if (!name) return;
    if (players.length >= MAX_GIOCATORI) {
      Alert.alert('Festa piena! 🎉', `Massimo ${MAX_GIOCATORI} giocatori nella festa grande.`);
      return;
    }
    const p = nuovoGiocatore(name, players.length);
    setPlayers((prev) => [...prev, p]);
    setSelectedId(p.id);
    setNewName('');
    parla(`Benvenuto ${name}!`);
  }

  // Foto profilo dalla galleria: ritaglio quadrato, qualità bassa,
  // salvata piccola sul telefono. Se il permesso è negato, resta l'avatar.
  async function scegliFotoProfilo(p: Player) {
    try {
      const permesso = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permesso.granted) {
        Alert.alert(
          'Permesso foto negato',
          'Senza permesso non posso aprire la galleria. Puoi usare avatar emoji e colore, oppure dare il permesso nelle impostazioni del telefono.',
        );
        return;
      }
      const esito = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.35,
        base64: true,
      });
      if (esito.canceled || !esito.assets || esito.assets.length === 0) return;
      const asset = esito.assets[0];
      if (!asset.base64) {
        Alert.alert('Foto non letta', 'Prova con un’altra foto, oppure usa avatar emoji e colore.');
        return;
      }
      const tipo = asset.mimeType && asset.mimeType.startsWith('image/')
        ? asset.mimeType : 'image/jpeg';
      const dataUri = `data:${tipo};base64,${asset.base64}`;
      if (dataUri.length > FOTO_MAX_CARATTERI) {
        Alert.alert(
          'Foto troppo grande',
          'Questa foto è troppo pesante per salvarla nell’app. Scegline una più semplice, oppure usa avatar emoji e colore.',
        );
        return;
      }
      aggiorna(p.id, { photo: dataUri });
      parla(`Foto profilo di ${p.name} messa!`);
    } catch (e) {
      Alert.alert('Foto non riuscita', 'Qualcosa è andato storto con la galleria. Puoi usare avatar emoji e colore.');
    }
  }

  function assegnaObbligo(chi?: Player) {
    const scelto = caso(obblighiAttivi);
    const p = chi || selected;
    const testo = p ? `${p.name}: ${scelto}` : scelto;
    setObbligo(testo);
    setObbligoPerId(p ? p.id : '');
    setObbligoPerIds(p ? [p.id] : []);
    festa();
    if (p) voceComica(p.name, 'paga', `Obbligo! ${scelto}`);
    else { setMessaggio(caso(BATTUTE)); parla(`Obbligo! ${testo}`); }
    suono('pegno');
    return testo;
  }

  function obbligoFatto() {
    // Singolo o squadra insieme: conta per tutti quelli che pagano pegno.
    const ids = obbligoPerIds.length ? obbligoPerIds : (obbligoPerId ? [obbligoPerId] : []);
    if (ids.length) {
      setPlayers((prev) => prev.map((x) => (ids.includes(x.id)
        ? { ...x, obblighiFatti: x.obblighiFatti + 1, stagioneObblighi: (x.stagioneObblighi || 0) + 1 }
        : x)));
    }
    const nomiFatto = players.filter((x) => ids.includes(x.id)).map((x) => x.name);
    setObbligoPerIds([]);
    setObbligo('');
    if (nomiFatto.length) voceComica(nomiFatto.join(' e '), 'fatto');
    else { setMessaggio('Obbligo fatto! Che campione!'); parla('Obbligo fatto! Bravo!'); }
    suono('fatto');
    festa();
  }

  function giraRuota(perChi?: Player) {
    if (wheelSpinning) return;
    setWheelSpinning(true);
    setObbligo('');
    parla('Gira, gira, gira…');
    suono('ruota');
    wheelDeg.current += 1440 + Math.floor(Math.random() * 360);
    Animated.timing(wheelRot, {
      toValue: wheelDeg.current,
      duration: 2600,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setWheelSpinning(false);
      assegnaObbligo(perChi);
    });
  }

  function daiShot() {
    if (!selected) return;
    if (!alcoholMode) {
      Alert.alert('🔒 Modalità alcol a pagamento', 'Sblocco alcol 1,99 € solo 18+: anteprima, presto. Gratis usa la ruota degli obblighi, senza alcol.');
      return;
    }
    if (minorenneConData(selected)) {
      Alert.alert('Solo maggiorenni', `${selected.name} risulta sotto i 18 anni dalla data di nascita nel profilo: niente shot. Penitenza: obbligo dell’app o 3 bicchieri grandi d’acqua.`);
      return;
    }
    if (!selected.drinks) {
      Alert.alert('Non beve', `${selected.name} ha scelto di non bere. Penitenza: obbligo dell’app o 3 bicchieri grandi d’acqua.`);
      return;
    }
    if (selected.shots >= MAX_SHOT) {
      Alert.alert('Limite raggiunto', `Massimo ${MAX_SHOT} shot a serata. Ora acqua e pausa.`);
      return;
    }
    if (daFrenare) {
      Alert.alert(
        'Livelli da pareggiare',
        `${selected.name} ha già bevuto più degli altri: freniamo con acqua e pausa, niente altro shot per ora.`,
        [
          { text: 'Ok, acqua', onPress: penitenzaAcqua },
          { text: 'Annulla', style: 'cancel' },
        ],
      );
      return;
    }
    const conferma = () => {
      aggiorna(selected.id, { shots: selected.shots + 1 });
      parla(`Shot per ${selected.name}. Totale ${selected.shots + 1} su ${MAX_SHOT}.`);
    };
    if (selected.allergies.trim()) {
      Alert.alert(
        'Attenzione allergie',
        `${selected.name} ha dichiarato: ${selected.allergies}. Controllate che lo shot non contenga quella cosa. Se non siete sicuri, niente shot: penitenza.`,
        [
          { text: 'Annulla', style: 'cancel' },
          { text: 'Controllato, va bene', onPress: conferma },
        ],
      );
      return;
    }
    conferma();
  }

  function penitenzaAcqua() {
    if (!selected) return;
    aggiorna(selected.id, {
      water: selected.water + 3,
      stagioneAcqua: (selected.stagioneAcqua || 0) + 3,
    });
    setObbligo(`${selected.name}: 3 bicchieri grandi d’acqua. Verso il trofeo Campione d’acqua!`);
    setObbligoPerId(selected.id);
    setObbligoPerIds([selected.id]);
    setMessaggio(caso(BATTUTE));
    festa();
    parla(`${selected.name}, tre bicchieri grandi d’acqua!`);
  }

  function battuta() {
    const b = caso(BATTUTE);
    setMessaggio(b);
    dadoDice(b, '😂');
  }

  // --- Dado parlante: "Dai, sbrigati!" se uno ci mette troppo ---
  // Chi stiamo aspettando adesso? Obbligo da fare, risposta da dare
  // o turno da giocare. Se nessuno deve fare niente, il dado tace.
  const attesaDado: { nome: string; cosa: string; chiave: string } | null = (() => {
    const perId = (id: string) => players.find((pl) => pl.id === id);
    if (obbligo && (obbligoPerId || obbligoPerIds.length)) {
      const chi = perId(obbligoPerId) || perId(obbligoPerIds[0]) || selected;
      if (chi) return { nome: chi.name, cosa: 'fare l’obbligo', chiave: `obbligo-${chi.id}-${obbligo}` };
    }
    if (extremeText && selected) {
      return { nome: selected.name, cosa: extremeKind === 'verita' ? 'rispondere' : 'fare l’obbligo', chiave: `estrema-${selected.id}-${extremeText}` };
    }
    if (veritaTesto && selected) {
      return { nome: selected.name, cosa: 'rispondere', chiave: `verita-${selected.id}-${veritaTesto}` };
    }
    if (secretObbligo && !secretRevealed && secretGuesser) {
      return { nome: secretGuesser.name, cosa: 'indovinare', chiave: `segreto-${secretGuesser.id}-${secretObbligo}` };
    }
    if (screen === 'quiz' && players.length) {
      const chi = players[quizTurn % players.length];
      return { nome: chi.name, cosa: 'rispondere al quiz', chiave: `quiz-${chi.id}-${quizIdx}` };
    }
    if (noPhoneStarted && noPhoneText && noPhonePlayer) {
      return { nome: noPhonePlayer.name, cosa: 'fare l’obbligo', chiave: `senzatelefono-${noPhonePlayer.id}-${noPhoneText}` };
    }
    if (coupleText && coppiaA) {
      return { nome: coppiaA.name, cosa: 'rispondere', chiave: `coppia-${coppiaA.id}-${coupleText}` };
    }
    if (kidsText && selected) {
      return { nome: selected.name, cosa: kidsKind === 'verita' ? 'rispondere' : 'fare l’obbligo dolce', chiave: `bambini-${selected.id}-${kidsText}` };
    }
    if (birthdayText && selected) {
      return { nome: selected.name, cosa: 'fare l’obbligo di compleanno', chiave: `compleanno-${selected.id}-${birthdayText}` };
    }
    if (duelText && !duelWinner && duelloA) {
      return { nome: duelloA.name, cosa: 'giocare la sfida', chiave: `duello-${duelloA.id}-${duelText}-${duelScore.join('-')}` };
    }
    if (travelText && players.length) {
      const chi = players[travelTurn % players.length];
      return { nome: chi.name, cosa: 'rispondere a voce', chiave: `viaggio-${chi.id}-${travelText}` };
    }
    if (barText && !barWinner) {
      return { nome: barNameA, cosa: 'giocare la sfida bar', chiave: `bar-${barText}-${barScore.join('-')}` };
    }
    return null;
  })();
  const attesaChiave = attesaDado ? attesaDado.chiave : '';
  const attesaNome = attesaDado ? attesaDado.nome : '';
  const attesaCosa = attesaDado ? attesaDado.cosa : '';

  // Richiami crescenti: dopo circa 20 secondi "Dai [nome], sbrigati!",
  // poi a 45 e a 75 secondi sempre più buffi. Qualsiasi tocco sullo
  // schermo (attivitaTick) o il "fatto" fermano tutto e ripartono.
  useEffect(() => {
    if (!dadoParlanteAttivo || !attesaChiave || showTutorial) return;
    const richiami = [20000, 45000, 75000, 110000].map((ms, livello) =>
      setTimeout(() => {
        // Al quarto richiamo, con chi non collabora il dado è un
        // pochino aggressivo ma comico, mai insulti/offese vere.
        const frase = livello >= 3
          ? fraseComica(FRASI_DADO_GRINTOSO, attesaNome)
          : fraseComica(FRASI_SBRIGATI[livello], attesaNome);
        dadoDice(
          `${frase} Devi ${attesaCosa}!`,
          livello === 0 ? '⏰' : livello === 1 ? '😴' : livello === 2 ? '🤣' : '😤',
          true,
        );
        try { Vibration.vibrate(livello === 0 ? 120 : [0, 120, 70, 120]); } catch (e) {}
      }, ms),
    );
    return () => richiami.forEach(clearTimeout);
    // dadoDice cambia a ogni render: il timer deve dipendere solo
    // dall'attesa, dall'interruttore e dai tocchi sullo schermo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attesaChiave, attesaNome, attesaCosa, dadoParlanteAttivo, attivitaTick, showTutorial]);

  // ---------- Dadi che rotolano ----------
  function lanciaDadi() {
    if (diceRolling) return;
    setDiceRolling(true);
    setObbligo('');
    parla('Dadi in aria!');
    diceBounce.setValue(0);
    Animated.sequence([
      Animated.timing(diceBounce, { toValue: -46, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(diceBounce, { toValue: 0, duration: 340, easing: Easing.bounce, useNativeDriver: true }),
      Animated.timing(diceBounce, { toValue: -22, duration: 200, useNativeDriver: true }),
      Animated.timing(diceBounce, { toValue: 0, duration: 300, easing: Easing.bounce, useNativeDriver: true }),
    ]).start();
    let giri = 0;
    const timer = setInterval(() => {
      giri++;
      setDice(Array.from({ length: diceCount }, () => 1 + Math.floor(Math.random() * 6)));
      if (giri >= 12) {
        clearInterval(timer);
        const result = Array.from({ length: diceCount }, () => 1 + Math.floor(Math.random() * 6));
        setDice(result);
        setDiceRolling(false);
        const totale = result.reduce((a, b) => a + b, 0);
        const chi = players.length ? players[totale % players.length] : null;
        setMessaggio(chi ? `Totale ${totale}: tocca a ${chi.name}!` : `Totale ${totale}`);
        setDiceHistory((h) => [`${result.join('+')} = ${totale}${chi ? ' → ' + chi.name : ''}`, ...h].slice(0, 5));
        if (chi) setSelectedId(chi.id);
        parla(`Dadi: ${result.join(', ')}. Totale ${totale}.${chi ? ' Tocca a ' + chi.name + '!' : ''}`);
      }
    }, 90);
  }

  // ---------- Quiz ----------
  function rispondiQuiz(i: number) {
    const domanda = quizAttivo[quizIdx % quizAttivo.length];
    const chi = players[quizTurn % players.length];
    if (i === domanda.answer) {
      setQuizFeedback(`✅ Giusto, ${chi?.name || ''}! +1 punto`);
      if (chi) {
        setQuizScore((s) => ({ ...s, [chi.id]: (s[chi.id] || 0) + 1 }));
        vittoria(chi);
      }
    } else {
      setQuizFeedback(`❌ Sbagliato! La risposta giusta era: ${domanda.options[domanda.answer]}`);
      if (chi) voceComica(chi.name, 'perde', 'Risposta sbagliata al quiz! Obbligo in arrivo?');
      else parla('Sbagliato! Obbligo in arrivo?');
      if (chi) setSelectedId(chi.id);
    }
    setQuizIdx(quizIdx + 1);
    setQuizTurn(quizTurn + 1);
  }

  // ---------- Verità o Obbligo ----------
  function verita() {
    const pool = kidsMode
      ? [...VERITA_BAMBINI, ...testiCarte('verita', ['family'])]
      : [...VERITA, ...testiCarte('verita', ['verita', 'serata'])];
    const t = caso(pool);
    setVeritaTesto(`🤫 Verità per ${selected?.name || ''}: ${t}`);
    setObbligo('');
    parla(`Verità! ${t}`);
  }

  // ---------- Reazione veloce ----------
  function avviaReazione() {
    setReactionState('wait');
    const attesa = 1200 + Math.random() * 2800;
    reactionTimer.current = setTimeout(() => {
      reactionStart.current = Date.now();
      setReactionState('go');
      parla('Via!');
    }, attesa);
  }

  function toccaReazione() {
    if (reactionState === 'wait') {
      clearTimeout(reactionTimer.current);
      setReactionState('early');
      parla('Troppo presto!');
      return;
    }
    if (reactionState !== 'go') return;
    const tempo = Date.now() - reactionStart.current;
    const times: (number | null)[] = [...reactionTimes];
    times[reactionTurn] = tempo;
    setReactionTimes(times);
    setReactionState('idle');
    parla(`${tempo} millisecondi!`);
    if (reactionTurn === 0) {
      setReactionTurn(1);
      setMessaggio(`Tocca a ${players[1]?.name || 'Giocatore 2'}: batterà ${tempo} ms?`);
    } else {
      const [a, b] = times;
      if (a !== null && b !== null) {
        const vincitore = a === b ? null : players[a < b ? 0 : 1];
        const perdente = a === b ? null : players[a < b ? 1 : 0];
        setMessaggio(vincitore ? `⚡ Vince ${vincitore.name}! Chi perde paga il pegno.` : '⚡ Pari incredibile!');
        parla(vincitore ? `Vince ${vincitore.name}!` : 'Pari!');
        vittoria(vincitore || undefined);
        if (perdente) setSelectedId(perdente.id);
      }
      setReactionTurn(0);
      setReactionTimes([null, null]);
    }
  }

  // ---------- Torneo settimanale Lega ----------
  const settimanaStart = inizioSettimana(premiumNow);
  const settimanaEnd = settimanaStart + 7 * 24 * 60 * 60 * 1000 - 1;
  const settimanaKey = chiaveSettimana(premiumNow);
  const campioneSettimana = weeklyChampions.find((c) => c.weekKey === settimanaKey) || null;
  const campioniPassati = weeklyChampions.filter((c) => c.weekKey !== settimanaKey);
  const iscrittiSettimanale = players.filter((pl) => weeklyEntrants.includes(pl.id));
  const linguaTorneo = linguaDi(weeklyLanguage);

  function toggleIscrittoSettimanale(id: string) {
    setWeeklyEntrants((prev) => (prev.includes(id)
      ? prev.filter((x) => x !== id)
      : [...prev, id]));
  }

  function annullaCampioneSettimana() {
    if (!campioneSettimana) return;
    Alert.alert(
      'Annullare il campione di questa settimana?',
      'Solo se hai sbagliato: tolgo corona, punti extra e il mese Premium gratis vinto, poi potete rigiocare il torneo settimanale.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sì, annulla', style: 'destructive',
          onPress: () => {
            setPlayers((prev) => prev.map((x) => (x.id === campioneSettimana.championId
              ? {
                ...x,
                stagioneTornei: Math.max(0, (x.stagioneTornei || 0) - 1),
                stagionePuntiExtra: Math.max(0, (x.stagionePuntiExtra || 0) - campioneSettimana.pointsAwarded),
              }
              : x)));
            if (campioneSettimana.premiumDaysAwarded) {
              setPremiumRewardUntil((prev) => {
                if (!prev) return prev;
                const tolto = prev - campioneSettimana.premiumDaysAwarded! * 24 * 60 * 60 * 1000;
                return tolto > Date.now() ? tolto : null;
              });
            }
            setWeeklyChampions((prev) => prev.filter((c) => c.weekKey !== settimanaKey));
            setTorneoChampion('');
          },
        },
      ],
    );
  }

  // ---------- Torneo ----------
  function avviaTorneo(settimanale = false) {
    const partecipanti = settimanale ? iscrittiSettimanale : players;
    if (settimanale && campioneSettimana) {
      Alert.alert('👑 Campione già incoronato',
        `${campioneSettimana.championName} è il campione di questa settimana. ` +
        'Il prossimo Torneo settimanale Lega parte lunedì.');
      return;
    }
    if (partecipanti.length < 2) {
      Alert.alert('Servono almeno 2 giocatori',
        settimanale
          ? 'Iscrivi almeno 2 giocatori presenti toccando i loro nomi.'
          : 'Aggiungi almeno 2 giocatori in Serata.');
      return;
    }
    setTorneoSettimanaleAttivo(settimanale);
    const shuffled = mescola(partecipanti);
    const round: Player[][] = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      round.push(shuffled.slice(i, i + 2));
    }
    setTorneoRound(round);
    setTorneoWinners([]);
    setTorneoChampion('');
    setMessaggio(settimanale
      ? `🏅 Torneo settimanale Lega iniziato in ${linguaTorneo.nome}! Tocca il vincitore di ogni sfida.`
      : '🏆 Torneo iniziato! Tocca il vincitore di ogni sfida.');
    parla(settimanale
      ? `Torneo settimanale Lega iniziato! Campione: corona, ${PUNTI.torneoSettimanale} punti Lega extra e trofeo grande, un mese Premium gratis con dadi personalizzati e sfondi belli!`
      : 'Torneo iniziato! Che vinca il migliore!', true,
    settimanale ? linguaTorneo.locale : 'it-IT');
  }

  function torneoVince(matchIdx: number, vincitore: Player) {
    const perdente = torneoRound[matchIdx].find((p) => p.id !== vincitore.id);
    vittoria(vincitore);
    if (perdente) setSelectedId(perdente.id);
    const winners = [...torneoWinners, vincitore];
    const remaining = torneoRound.filter((_, i) => i !== matchIdx);
    if (remaining.length === 0) {
      if (winners.length === 1) {
        const settimanale = torneoSettimanaleAttivo && !campioneSettimana;
        torneoVinto(winners[0], settimanale);
        if (settimanale) {
          // Trofeo grande: 1 mese Premium gratis locale. Se un mese vinto
          // è già attivo, i 30 giorni si aggiungono alla scadenza.
          const oraVittoria = Date.now();
          const nuovaScadenzaPremium = Math.max(oraVittoria, premiumRewardUntil || 0)
            + PREMIO_CAMPIONE_MS;
          setPremiumRewardUntil(nuovaScadenzaPremium);
          setPremiumNow(oraVittoria);
          const record: WeeklyChampion = {
            weekKey: settimanaKey,
            weekStart: settimanaStart,
            weekEnd: settimanaEnd,
            championId: winners[0].id,
            championName: winners[0].name,
            language: weeklyLanguage,
            pointsAwarded: PUNTI.torneoSettimanale,
            decidedAt: oraVittoria,
            premiumDaysAwarded: PREMIO_CAMPIONE_GIORNI,
            premiumRewardUntil: nuovaScadenzaPremium,
          };
          setWeeklyChampions((prev) => [record,
            ...prev.filter((c) => c.weekKey !== settimanaKey)].slice(0, 52));
        }
        setTorneoSettimanaleAttivo(false);
        setTorneoChampion(winners[0].name);
        setTorneoRound([]);
        setTorneoWinners([]);
        setMessaggio(settimanale
          ? `👑 Campione settimanale Lega: ${winners[0].name}! +${PUNTI.torneoSettimanale} punti Lega extra e trofeo grande: 1 mese Premium gratis, dadi personalizzati e sfondi belli sbloccati!`
          : `👑 Campione del torneo: ${winners[0].name}!`);
        parla(settimanale
          ? `Campione settimanale Lega: ${winners[0].name}! Corona, ${PUNTI.torneoSettimanale} punti extra e trofeo grande: un mese Premium gratis, dadi personalizzati e sfondi belli!`
          : `Campione del torneo: ${winners[0].name}!`, true,
        settimanale ? linguaTorneo.locale : 'it-IT');
        festa();
      } else {
        const next: Player[][] = [];
        for (let i = 0; i < winners.length; i += 2) next.push(winners.slice(i, i + 2));
        setTorneoRound(next);
        setTorneoWinners([]);
        setMessaggio('🏆 Nuovo turno del torneo!');
        parla('Nuovo turno del torneo!');
      }
    } else {
      setTorneoRound(remaining);
      setTorneoWinners(winners);
    }
  }

  // --- 4) Profilo medaglie collezionabili ---
  function medaglieDi(p: Player) {
    const chatCount = chatMessages.filter((m) => m.playerId === p.id).length;
    const giftCount = chatMessages.filter((m) => m.playerId === p.id && m.gift).length;
    const campioni = weeklyChampions.filter((c) => c.championId === p.id).length;
    const serie = dailyDone[p.id]?.streak || 0;
    const defs: { emoji: string; nome: string; valore: number; soglia: number }[] = [
      { emoji: '🏅', nome: 'Prima vittoria', valore: p.stagioneVittorie || 0, soglia: 1 },
      { emoji: '🔥', nome: '5 vittorie', valore: p.stagioneVittorie || 0, soglia: 5 },
      { emoji: '👑', nome: '10 vittorie', valore: p.stagioneVittorie || 0, soglia: 10 },
      { emoji: '🎡', nome: 'Primo pegno pagato', valore: p.stagioneObblighi || 0, soglia: 1 },
      { emoji: '😂', nome: '10 pegni pagati', valore: p.stagioneObblighi || 0, soglia: 10 },
      { emoji: '🎭', nome: '25 pegni pagati', valore: p.stagioneObblighi || 0, soglia: 25 },
      { emoji: '💧', nome: 'Amico dell’acqua', valore: p.stagioneAcqua || 0, soglia: 3 },
      { emoji: '🌊', nome: 'Campione d’acqua', valore: p.stagioneAcqua || 0, soglia: 10 },
      { emoji: '🏆', nome: 'Vincitore di torneo', valore: p.stagioneTornei || 0, soglia: 1 },
      { emoji: '👑🏅', nome: 'Campione settimanale', valore: campioni, soglia: 1 },
      { emoji: '💬', nome: 'Prima chat', valore: chatCount, soglia: 1 },
      { emoji: '🗣️', nome: '10 messaggi in chat', valore: chatCount, soglia: 10 },
      { emoji: '🎁', nome: 'Primo regalo in chat', valore: giftCount, soglia: 1 },
      { emoji: '💎', nome: '5 regali in chat', valore: giftCount, soglia: 5 },
      { emoji: '🌅', nome: 'Serie giornaliera 3 giorni', valore: serie, soglia: 3 },
      { emoji: '☀️', nome: 'Serie giornaliera 7 giorni', valore: serie, soglia: 7 },
    ];
    return defs.map((d) => ({ ...d, sbloccata: d.valore >= d.soglia }));
  }

  // Giochi veri, una cosa sola: gli extra stanno nelle sezioni
  // Serata/Sfide/Social/Premi (SEZIONI_MENU), niente doppioni qui.
  // Tutti i giochi esistenti, un solo catalogo: Home, ricerca e
  // preferiti vedono gli stessi giochi con regole/turni/penalità.
  const GIOCHI: { id: Screen; emoji: string; nome: string; colori: [string, string] }[] =
    CATALOGO_GIOCHI.map((g) => ({ id: g.id, emoji: g.emoji, nome: g.nome, colori: g.colori }));

  // Ricerca giochi (anche senza accenti) + solo preferiti con la stella.
  const giochiFiltrati = useMemo(() => GIOCHI
    .filter((g) => !configRemota.gamesDisabled.includes(g.id))
    .filter((g) => {
      if (onlyFavorites && !favoriteGames.includes(g.id)) return false;
      const cerca = normalizzaPerFiltro(gameSearchDebounced.trim());
      return !cerca || normalizzaPerFiltro(g.nome).includes(cerca);
    }),
  // GIOCHI è una lista fissa: ricalcola solo se cambiano i filtri.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [configRemota.gamesDisabled, onlyFavorites, favoriteGames, gameSearchDebounced]);

  const wheelSpin = wheelRot.interpolate({
    inputRange: [0, 360], outputRange: ['0deg', '360deg'], extrapolate: 'extend',
  });

  const bloccoObbligo = !!obbligo && (
    <View>
      <Text style={styles.obbligo}>{obbligo}</Text>
      <Bottone testo="✅ Obbligo fatto!" colori={['#43A047', '#1B5E20']} onPress={obbligoFatto} />
      <Bottone testo="🔊 Ascolta a voce" colori={['#0277BD', '#01579B']} onPress={() => parla(obbligo)} piccolo />
      <Bottone testo="🎵 Video TikTok (solo se vuoi tu)" colori={['#263238', '#000000']} piccolo
        onPress={() => setScreen('video')} />
      <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>🎵 Video solo a scelta tua. Mai obbligatorio.</Text>
      <Bottone testo="👑 Ruota della vergogna" colori={['#FF8F00', '#E65100']} piccolo
        onPress={() => {
          if (obbligoPerId) setVergognaId(obbligoPerId);
          setScreen('vergogna');
        }} />
    </View>
  );

  // Home stile gioco mobile: valori veri del giocatore scelto.
  const puntiLegaHome = selected ? puntiStagione(selected) : 0;
  const moneteSerataHome = selected ? puntiSerata(selected) : 0;
  const livelloHome = livelloLega(puntiLegaHome);
  const ruotaPremiPronta = wheelReward.lastDay !== oggiKey;
  const sfidaGiornoPronta = !selected || dailyDone[selected.id]?.lastDay !== oggiKey;
  const obbligoMondialePronto = !selected || worldDone[selected.id] !== oggiKey;
  const forzieriHome: { emoji: string; nome: string; pronto: boolean; screen: Screen }[] = [
    { emoji: '🎡', nome: 'Ruota premi', pronto: ruotaPremiPronta, screen: 'ruota-premi' },
    { emoji: '🌅', nome: 'Sfida giorno', pronto: sfidaGiornoPronta, screen: 'sfida-giornaliera' },
    { emoji: '🤝', nome: 'Squadre', pronto: true, screen: 'squadre' },
    { emoji: '🌍', nome: 'Obbligo mondo', pronto: obbligoMondialePronto, screen: 'obbligo-mondiale' },
  ];

  // Segnaposto onesto: nessuna pubblicità vera finché non c'è Google Play.
  const spazioPubblicita = premiumAttivo ? (
    <View style={styles.noAds}>
      <Text style={styles.noAdsText}>
        {premioCampioneAttivo
          ? '👑💎 Mese Premium gratis attivo: niente pubblicità!'
          : '💎 Premium attivo: niente pubblicità!'}{' '}
        {giorniRimasti === 1 ? 'Resta 1 giorno.' : `Restano ${giorniRimasti} giorni.`}
      </Text>
    </View>
  ) : (
    <Pressable style={styles.adPlaceholder} onPress={() => setScreen('premium')} accessibilityRole="button" accessibilityLabel="Premium: 3 giorni gratis, poi 2,99 euro al mese, niente pubblicità">
      <Text style={styles.adTitle}>📺 Spazio pubblicità</Text>
      <Text style={styles.adText}>
Segnaposto: nessuna pubblicità vera. Premium: 3 giorni gratis, poi 2,99 €/mese.
      </Text>
    </Pressable>
  );

  // --- Navigazione 0.3.1: Gioca = partita veloce a un gioco a caso,
  // Giochi = scegli tu. Riga menu unica per Home e sezioni. ---
  const premiPronti = forzieriHome.filter((f) => f.pronto).length;

  // --- 0.4.0 Flusso partita: pre-partita -> round -> riepilogo ---
  const filtroAttivo: 'family' | 'serata' = kidsMode ? 'family' : filtroHome;
  const giochiPiramide = CATALOGO_GIOCHI.filter((g) =>
    !configRemota.gamesDisabled.includes(g.id)
    && (filtroAttivo === 'family' ? g.family : g.serata));
  function giocoCatalogo(id: Screen) {
    return CATALOGO_GIOCHI.find((g) => g.id === id)
      || CATALOGO_GIOCHI[0];
  }
  function apriPrePartita(id: Screen) {
    if (configRemota.gamesDisabled.includes(id)) {
      Alert.alert('⏸ Gioco in pausa', 'Questo gioco è spento dal creatore per ora. Scegline un altro!');
      return;
    }
    suono('musica');
    setObbligo('');
    setPreGiocoId(id);
    setScreen('pre-partita');
  }
  function giocaVeloce() {
    const pool = giochiPiramide.length ? giochiPiramide : CATALOGO_GIOCHI;
    apriPrePartita(caso(pool).id);
  }
  function giocatoreTurno(p: PartitaStato | null = partita) {
    if (!players.length) return undefined;
    return players[(p ? p.turnoIdx : 0) % players.length];
  }
  function avviaPartita(giocoId: Screen) {
    const punti: Record<string, number> = {};
    const strisce: Record<string, number> = {};
    players.forEach((pl) => { punti[pl.id] = 0; strisce[pl.id] = 0; });
    const idx = Math.max(0, players.findIndex((pl) => pl.id === selectedId));
    setPartita({
      giocoId, round: 1, turnoIdx: idx, azioniRound: 0,
      punti, strisce, strisceMax: { ...strisce }, bonusUsati: {},
      premiata: false,
    });
    setPenalita(null);
    setPenalitaMostra(false);
    setSorpresa(null);
    registraModalita(giocoId);
    accodaAzione('partita-iniziata', giocoId);
    suono('musica');
    const g = giocoCatalogo(giocoId);
    parla(`Partita a ${g.nome}! Round 1 di ${configRemota.rounds}. Tocca a ${players[idx]?.name || 'giocatore'}.`);
    setScreen('partita');
  }
  // Avanza turno; giro completo dei giocatori = nuovo round.
  function avanzaPartita(p: PartitaStato): { p: PartitaStato; fine: boolean } {
    const azioni = p.azioniRound + 1;
    if (azioni >= Math.max(1, players.length)) {
      const round = p.round + 1;
      return {
        p: { ...p, round, azioniRound: 0, turnoIdx: (p.turnoIdx + 1) % Math.max(1, players.length) },
        fine: round > configRemota.rounds,
      };
    }
    return {
      p: { ...p, azioniRound: azioni, turnoIdx: (p.turnoIdx + 1) % Math.max(1, players.length) },
      fine: false,
    };
  }
  function chiudiPartita(p: PartitaStato) {
    let vincitore = players[0];
    players.forEach((pl) => {
      if ((p.punti[pl.id] || 0) > (p.punti[vincitore?.id || ''] || 0)) vincitore = pl;
    });
    if (!p.premiata) {
      players.forEach((pl) => registraStat(pl.id, {
        partite: 1, partiteVinte: vincitore && pl.id === vincitore.id ? 1 : 0,
      }));
    }
    if (vincitore && !p.premiata) {
      setPlayers((prev) => prev.map((pl) => pl.id === vincitore.id
        ? { ...pl, wins: pl.wins + 1, stagioneVittorie: (pl.stagioneVittorie || 0) + 1 }
        : pl));
    }
    setPartita({ ...p, premiata: true });
    setPenalita(null);
    setBurst((b) => b + 1);
    if (vincitore) commentoEventoIa({
      tipo: 'riepilogo', nome: vincitore.name, faccia: '🏆', effetto: 'riepilogo', importante: true,
      annuncio: `Partita finita! Vince ${vincitore.name} con ${p.punti[vincitore.id] || 0} punti!`,
      contesto: `Riepilogo partita ${giocoCatalogo(p.giocoId).nome}: vince ${vincitore.name} con ${p.punti[vincitore.id] || 0} punti, striscia massima ${p.strisceMax[vincitore.id] || 0}.`,
    });
    setScreen('riepilogo');
  }
  function dopoAzione(p: PartitaStato) {
    accodaAzione('azione-partita', `${p.giocoId} round ${p.round}`);
    const { p: prossima, fine } = avanzaPartita(p);
    if (fine) { chiudiPartita(prossima); return; }
    setPartita(prossima);
    const chi = giocatoreTurno(prossima);
    // Non tagliare il commento dell'evento appena successo.
    if (chi && Date.now() - ultimoAnnuncioEventoRef.current > 9000) {
      parla(`Round ${prossima.round}. Tocca a ${chi.name}.`);
    }
  }
  function vinciRound() {
    if (!partita || penalita) return;
    const chi = giocatoreTurno();
    if (!chi) return;
    const striscia = partita.strisce[chi.id] || 0;
    const guadagno = Math.round(configRemota.points.roundBase * moltiplicatoreStriscia(striscia, configRemota));
    const nuovaStriscia = striscia + 1;
    registraStat(chi.id, { roundVinti: 1, roundGiocati: 1, punti: guadagno });
    commentoEventoIa({
      tipo: nuovaStriscia >= 2 ? 'striscia' : 'round-vinto',
      nome: chi.name, faccia: nuovaStriscia >= 2 ? '🔥' : '🏆',
      effetto: nuovaStriscia >= 2 ? 'striscia' : 'vittoria',
      importante: nuovaStriscia >= 3,
      annuncio: `${chi.name} vince il round! ${guadagno} punti, striscia ${nuovaStriscia}, prossimo moltiplicatore ${testoMoltiplicatore(nuovaStriscia, configRemota)}.`,
      contesto: `Round vinto, ${guadagno} punti, striscia ${nuovaStriscia}, moltiplicatore ${testoMoltiplicatore(nuovaStriscia, configRemota)}.`,
    });
    dopoAzione({
      ...partita,
      punti: { ...partita.punti, [chi.id]: (partita.punti[chi.id] || 0) + guadagno },
      strisce: { ...partita.strisce, [chi.id]: nuovaStriscia },
      strisceMax: { ...partita.strisceMax, [chi.id]: Math.max(partita.strisceMax[chi.id] || 0, nuovaStriscia) },
    });
  }
  function poolPenalita() {
    return kidsMode || filtroAttivo === 'family'
      ? [...OBBLIGHI_BAMBINI, ...obblighiFamilyCarte]
      : obblighiAttivi;
  }
  function perdiRound() {
    if (!partita || penalita) return;
    const chi = giocatoreTurno();
    if (!chi) return;
    // Sconfitta: striscia azzerata, penalità con timer e riscatto.
    registraStat(chi.id, { roundGiocati: 1 });
    setPartita({ ...partita, strisce: { ...partita.strisce, [chi.id]: 0 } });
    setPenalitaMostra(false);
    setPenalita({
      playerId: chi.id, tipo: 'obbligo',
      testo: caso(poolPenalita()),
      secondi: configRemota.timers.penaltySec, fase: 'attesa', sfidaLampo: '',
    });
    commentoEventoIa({
      tipo: 'penalita', nome: chi.name, faccia: '😜', effetto: 'pegno', importante: true,
      annuncio: `${chi.name} perde il round, striscia azzerata. Penalità: fai l’obbligo, passa, oppure rifiuta e fai il riscatto lampo.`,
      contesto: 'Round perso e penalità da scegliere: obbligo, passa sempre, oppure riscatto lampo.',
    });
  }
  function passaTurno() {
    if (!partita) return;
    if (penalita) { risolviPenalita('passa'); return; }
    const chi = giocatoreTurno();
    if (chi) registraStat(chi.id, { roundGiocati: 1 });
    if (chi) parla(`${chi.name} passa. Nessun blocco, si continua!`);
    dopoAzione(partita);
  }
  function usaBonus() {
    if (!partita || penalita) return;
    const chi = giocatoreTurno();
    if (!chi) return;
    if (partita.bonusUsati[chi.id]) {
      Alert.alert('⭐ Bonus già usato', `${chi.name} ha già usato il bonus in questa partita.`);
      return;
    }
    setPartita({
      ...partita,
      punti: { ...partita.punti, [chi.id]: (partita.punti[chi.id] || 0) + configRemota.points.bonus },
      bonusUsati: { ...partita.bonusUsati, [chi.id]: true },
    });
    suono('fatto');
    parla(`Bonus per ${chi.name}: più ${configRemota.points.bonus} punti!`);
  }
  function cambiaTipoPenalita(tipo: PenalitaStato['tipo']) {
    if (!penalita) return;
    const chi = players.find((pl) => pl.id === penalita.playerId);
    setPenalitaMostra(false);
    if (tipo === 'vergogna' && chi) setVergognaId(chi.id);
    setPenalita({
      ...penalita, tipo, secondi: configRemota.timers.penaltySec, fase: 'attesa', sfidaLampo: '',
      testo: tipo === 'vergogna'
        ? 'Gira la Ruota della vergogna: corona buffa e titolo comico, solo se vuoi.'
        : caso(poolPenalita()),
    });
    commentoEventoIa({
      tipo: 'penalita', nome: chi?.name, faccia: '👑', effetto: 'pegno',
      annuncio: tipo === 'vergogna'
        ? 'Ruota della vergogna scelta! Corona buffa solo se vuoi, passa sempre.'
        : tipo === 'segreto'
          ? 'Obbligo segreto scelto! Lo vede solo chi deve farlo.'
          : 'Obbligo scelto! Passa sempre possibile.',
      contesto: `Tipo penalità scelto: ${tipo}. Passa sempre possibile.`,
    });
  }
  function rifiutaPenalita() {
    if (!penalita) return;
    // Riscatto: sfida lampo per evitare la punizione.
    const sfida = caso(SFIDE_LAMPO);
    setPenalita({ ...penalita, fase: 'riscatto', secondi: configRemota.timers.redemptionSec, sfidaLampo: sfida });
    const chiR = players.find((pl) => pl.id === penalita.playerId);
    commentoEventoIa({
      tipo: 'riscatto', nome: chiR?.name, faccia: '⚡', effetto: 'sorpresa', importante: true,
      annuncio: 'Riscatto lampo! Completa la sfida e niente penalità.',
      contesto: `Riscatto lampo scelto al posto della penalità: ${sfida}`,
    });
  }
  function risolviPenalita(esito: 'fatto' | 'riscatto' | 'passa') {
    if (!partita || !penalita) return;
    const chi = players.find((pl) => pl.id === penalita.playerId);
    let p = partita;
    if (chi && esito !== 'passa') {
      const bonus = esito === 'fatto' ? configRemota.points.obligation : configRemota.points.redemption;
      p = { ...p, punti: { ...p.punti, [chi.id]: (p.punti[chi.id] || 0) + bonus } };
      registraStat(chi.id, { punti: bonus, obblighi: esito === 'fatto' ? 1 : 0 });
      if (esito === 'fatto') {
        setPlayers((prev) => prev.map((pl) => pl.id === chi.id
          ? { ...pl, obblighiFatti: pl.obblighiFatti + 1, stagioneObblighi: (pl.stagioneObblighi || 0) + 1 }
          : pl));
      }
      commentoEventoIa({
        tipo: esito === 'fatto' ? 'penalita' : 'riscatto',
        nome: chi.name, faccia: '🎉', effetto: 'fatto', importante: true,
        annuncio: esito === 'fatto'
          ? `Obbligo fatto, ${chi.name}! Più ${bonus} punti.`
          : `Riscatto riuscito, ${chi.name}! Niente penalità, più ${bonus} punti.`,
        contesto: esito === 'fatto' ? 'Penalità/obbligo completato con successo.' : 'Riscatto lampo riuscito, penalità evitata.',
      });
    } else if (chi) {
      parla(`${chi.name} passa la penalità. Nessun blocco, si continua!`);
      ultimoAnnuncioEventoRef.current = Date.now();
    }
    setPenalita(null);
    setPenalitaMostra(false);
    dopoAzione(p);
  }

  // --- 0.4.1 funzioni rete/sorprese/sicurezza/analytics ---
  function registraEvento(campo: 'eventi' | 'bug' | 'sorprese' | 'segnalazioni') {
    setAnalytics((prev) => ({ ...prev, [campo]: prev[campo] + 1 }));
    registraTelemetria(campo);
  }
  function registraModalita(giocoId: Screen) {
    setAnalytics((prev) => ({ ...prev, eventi: prev.eventi + 1,
      modalita: { ...prev.modalita, [giocoId]: (prev.modalita[giocoId] || 0) + 1 } }));
    registraTelemetria('modalita-giocata', giocoId);
  }
  function accodaAzione(tipo: string, dettaglio: string) {
    // Ogni azione resta in coda locale finché un vero canale realtime
    // aperto non la invia. Offline/aereo: mai persa, salvata sul telefono.
    setCodaSync((prev) => [...prev.slice(-99), {
      id: `q${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tipo, dettaglio, time: Date.now(),
    }]);
  }
  function aggiungiSegnalazione(tipo: string, nome: string, testo: string) {
    setSegnalazioni((prev) => [{ id: `s${Date.now()}`, tipo, nome,
      testo: analizzaTestoChat(testo, 'massimo').censurato,
      time: Date.now(), stato: offlineMode ? 'in coda offline' : 'in attesa host' },
      ...prev].slice(0, 50));
    registraEvento('segnalazioni');
    accodaAzione('segnalazione', tipo);
  }
  function segnalaObbligo(o: CustomObbligo) {
    aggiungiSegnalazione('obbligo', o.authorName, o.text);
    Alert.alert('🚩 Segnalato', 'Obbligo segnalato. L’host può toglierlo dalla lista.');
  }
  function mostraSorpresa() {
    if (!partita || penalita || sorpresa) return;
    const family = kidsMode || filtroAttivo === 'family';
    const scelta = caso(family ? SORPRESE_FAMILY : SORPRESE_SERATA);
    setSorpresa({ ...scelta, id: `sorpresa${Date.now()}`, family });
    registraEvento('sorprese');
    accodaAzione('sorpresa', scelta.titolo);
    commentoEventoIa({
      tipo: 'sorpresa', nome: giocatoreTurno()?.name, faccia: scelta.emoji,
      effetto: 'sorpresa', importante: true,
      annuncio: `Sorpresa! ${scelta.titolo}. ${scelta.testo} Passa sempre possibile.`,
      contesto: `Sorpresa dal vivo ${family ? 'Family' : 'Serata'}: ${scelta.titolo}. ${scelta.testo}`,
    });
  }
  function chiudiSorpresa(fatta: boolean) {
    const titolo = sorpresa?.titolo || 'Sorpresa';
    if (sorpresa) accodaAzione(fatta ? 'sorpresa-fatta' : 'sorpresa-passata', sorpresa.titolo);
    setSorpresa(null);
    if (fatta) {
      commentoEventoIa({
        tipo: 'sorpresa', nome: giocatoreTurno()?.name, faccia: '🎉', effetto: 'fatto',
        annuncio: 'Sorpresa fatta! Energia alle stelle!',
        contesto: `Sorpresa completata: ${titolo}.`,
      });
    } else {
      parla('Sorpresa passata. Nessun blocco, si continua!');
      ultimoAnnuncioEventoRef.current = Date.now();
    }
  }
  useEffect(() => {
    if (!partita || partita.premiata || !sorpreseAttive || penalita || sorpresa) return;
    const ms = (frequenzaSorprese === 'rara' ? Math.max(180, configRemota.timers.surpriseSec * 2) : frequenzaSorprese === 'spesso' ? Math.min(45, configRemota.timers.surpriseSec) : configRemota.timers.surpriseSec) * 1000;
    const timer = setInterval(mostraSorpresa, ms);
    return () => clearInterval(timer);
    // mostraSorpresa usa stato corrente; timer ricreato ai cambi chiave.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partita, sorpreseAttive, frequenzaSorprese, penalita, sorpresa, filtroAttivo, kidsMode, configRemota.timers.surpriseSec]);

  function urlRealtime() {
    try {
      const u = new URL(iaSupabaseUrl.trim());
      return `wss://${u.host}/realtime/v1/websocket?apikey=${encodeURIComponent(iaChiavePubblica.trim())}&vsn=1.0.0`;
    } catch (e) { return ''; }
  }
  function inviaCodaRealtime(): boolean {
    const ws = realtimeRef.current;
    if (!ws || ws.readyState !== 1 || offlineMode) return false;
    try {
      codaSync.forEach((a) => ws.send(JSON.stringify({
        topic: 'realtime:paga-pegno', event: 'broadcast',
        payload: { type: 'broadcast', event: a.tipo, payload: a }, ref: a.id,
      })));
      setCodaSync([]);
      setSyncStato('✅ Coda inviata sul canale realtime aperto.');
      return true;
    } catch (e) { return false; }
  }
  function sincronizzaOra() {
    if (offlineMode) {
      setSyncStato(`✈️ Offline: ${codaSync.length} azioni in coda sul telefono.`);
      Alert.alert('✈️ Offline', 'Azioni salvate in coda. Spegni Offline quando torna la linea.');
      return;
    }
    if (inviaCodaRealtime()) { Alert.alert('✅ Sincronizzato', 'Coda inviata sul canale realtime.'); return; }
    setSyncStato(`⏳ ${codaSync.length} azioni pronte. Server realtime non collegato: niente finto invio.`);
    Alert.alert('⏳ Pronto, non inviato',
      'Le azioni sono salvate sul telefono. Per inviarle serve realtime acceso dal creatore e canale aperto.');
  }
  useEffect(() => {
    if (!realtimeAttivo || offlineMode) {
      try { realtimeRef.current?.close(); } catch (e) {}
      realtimeRef.current = null;
      setRealtimeStato(offlineMode ? '✈️ Offline: realtime fermo, coda locale attiva.'
        : 'Spento: nessuna connessione finta.');
      return;
    }
    if (!iaSupabaseUrl.trim() || !iaChiavePubblica.trim()) {
      setRealtimeStato('⚠️ Manca indirizzo o chiave pubblica nell’area creatore.');
      return;
    }
    let ws: any;
    try {
      setRealtimeStato('⏳ Collegamento WebSocket in corso…');
      ws = new (globalThis as any).WebSocket(urlRealtime());
      realtimeRef.current = ws;
      ws.onopen = () => {
        setRealtimeStato('🟢 WebSocket aperto. Invio canale in corso…');
        try {
          ws.send(JSON.stringify({ topic: 'realtime:paga-pegno', event: 'phx_join',
            payload: { config: { broadcast: { self: false } } }, ref: 'join-1' }));
        } catch (e) {}
      };
      ws.onmessage = (ev: any) => {
        try {
          const msg = JSON.parse(String(ev.data || ''));
          if (msg.event === 'phx_reply' && msg.payload?.status === 'ok') {
            setRealtimeStato('🟢 Realtime collegato davvero al canale paga-pegno.');
          } else if (msg.event === 'phx_reply') {
            setRealtimeStato('⚠️ WebSocket aperto, canale non accettato dal server.');
          }
        } catch (e) {}
      };
      ws.onerror = () => setRealtimeStato('🔴 Errore WebSocket: coda locale resta salvata.');
      ws.onclose = () => {
        if (realtimeRef.current === ws) realtimeRef.current = null;
        setRealtimeStato('⚪ WebSocket chiuso: coda locale resta salvata.');
      };
    } catch (e) {
      setRealtimeStato('🔴 WebSocket non disponibile: coda locale resta salvata.');
    }
    return () => { try { ws?.close(); } catch (e) {} };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realtimeAttivo, offlineMode, iaSupabaseUrl, iaChiavePubblica]);

  // --- 0.4.4 Controllo remoto: fetch, editor creatore, telemetria ---
  function registraTelemetria(tipo: string, dettaglio = '') {
    if (!telemetriaConsensoRef.current) return;
    setCodaTelemetria((prev) => [...prev.slice(-99), {
      id: `t${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tipo: tipo.slice(0, 40), dettaglio: dettaglio.slice(0, 60), time: Date.now(),
    }]);
  }
  useEffect(() => { telemetriaConsensoRef.current = telemetriaConsenso; }, [telemetriaConsenso]);
  useEffect(() => { registraTelemetria('schermata', screen); }, [screen]);
  // Cattura errori JS locali (tipo Crashlytics, ma solo sul telefono):
  // messaggio ripulito, niente email/link/dati personali, max 20.
  useEffect(() => {
    const eu = (globalThis as any).ErrorUtils;
    if (!eu || typeof eu.getGlobalHandler !== 'function') return;
    const precedente = eu.getGlobalHandler();
    eu.setGlobalHandler((errore: any, fatale?: boolean) => {
      setErroriLocali((prev) => [{
        id: `e${Date.now()}`, time: Date.now(),
        messaggio: pulisciTestoErrore(`${fatale ? 'Fatale: ' : ''}${errore?.message || errore}`),
      }, ...prev].slice(0, 20));
      if (typeof precedente === 'function') precedente(errore, fatale);
    });
    return () => { try { eu.setGlobalHandler(precedente); } catch (e) {} };
  }, []);
  async function scaricaConfigRemota(manuale = false) {
    if (configInCorso) return;
    if (!manuale && configUltimoFetch && Date.now() - configUltimoFetch < 5 * 60 * 1000) return;
    if (offlineMode) {
      setConfigStato(`✈️ Offline: uso cache config v${configRemota.version}.`);
      if (manuale) Alert.alert('✈️ Offline', 'Uso la config salvata sul telefono.');
      return;
    }
    const base = iaSupabaseUrl.trim().replace(/\/+$/, '');
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) || !iaChiavePubblica.trim() || iaChiavePubblica.trim().startsWith('sb_secret')) {
      setConfigStato(`Cache config v${configRemota.version}. Server non collegato: manca indirizzo o chiave pubblica nell’area creatore.`);
      if (manuale) Alert.alert('☁️ Non collegato', 'Manca indirizzo o chiave pubblica nell’area creatore. Uso la cache.');
      return;
    }
    setConfigInCorso(true);
    try {
      const risposta = await fetchConTimeout(
        `${base}/rest/v1/app_config?id=eq.paga-pegno&select=version,config,updated_at`,
        { headers: { apikey: iaChiavePubblica.trim(),
            Authorization: `Bearer ${iaChiavePubblica.trim()}` },
          }, 8000);
      if (!risposta.ok) throw new Error(`HTTP ${risposta.status}`);
      const righe = await risposta.json();
      const riga = Array.isArray(righe) ? righe[0] : null;
      if (!riga || !riga.config) throw new Error('tabella vuota');
      const cfg = pulisciConfigRemota({ ...riga.config,
        version: riga.version ?? riga.config.version,
        updatedAt: riga.updated_at || riga.config.updatedAt });
      if (cfg.version < configRemota.version) {
        setConfigStato(`Server v${cfg.version} più vecchia della cache v${configRemota.version}: tengo la cache.`);
        return;
      }
      setConfigRemota(cfg); setConfigBozza(cfg);
      setConfigUltimoFetch(Date.now());
      setConfigStato(`✅ Config v${cfg.version} scaricata dal server e salvata in cache.`);
      registraTelemetria('config-scaricata', `v${cfg.version}`);
      if (manuale) Alert.alert('✅ Config aggiornata', `Versione ${cfg.version} attiva subito, senza store.`);
    } catch (e: any) {
      setConfigStato(`⚠️ Server non raggiungibile (${pulisciTestoErrore(e?.message || e)}): uso cache config v${configRemota.version}.`);
      if (manuale) Alert.alert('⚠️ Non scaricata', 'Server o tabella non pronti. Uso la cache salvata: il gioco continua.');
    } finally { setConfigInCorso(false); }
  }
  // Scarica all'apertura (una volta) appena i dati locali sono pronti.
  useEffect(() => {
    if (!storageReady || configFetchFattoRef.current) return;
    configFetchFattoRef.current = true;
    scaricaConfigRemota(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageReady]);
  function applicaBozzaLocale() {
    const cfg = pulisciConfigRemota({ ...configBozza,
      version: Math.max(configBozza.version, configRemota.version) });
    setConfigRemota(cfg); setConfigBozza(cfg);
    setConfigStato(`🧪 Config v${cfg.version} applicata solo su questo telefono (prova creatore).`);
    Alert.alert('🧪 Prova locale', 'Attiva solo qui. Per tutti: pubblica sul server.');
  }
  function preparaSqlConfig() {
    const cfg = pulisciConfigRemota({ ...configBozza,
      version: Math.max(configBozza.version, configRemota.version + 1) });
    setConfigBozza(cfg);
    const json = JSON.stringify(cfg).replace(/'/g, "''");
    setConfigSql(
      `insert into public.app_config (id, version, config) values ('paga-pegno', ${cfg.version}, '${json}'::jsonb)\n` +
      `on conflict (id) do update set version = excluded.version, config = excluded.config, updated_at = now();`);
    Alert.alert('📋 SQL pronto', 'Copialo sotto e incollalo in Supabase → SQL Editor → Run. Poi i telefoni scaricano la nuova config.');
  }
  async function pubblicaConfigServer() {
    // Scrittura vera via REST: con la sola chiave pubblica e le
    // policy consigliate il server la rifiuta (giusto così). Mai
    // finto successo: si riporta la risposta vera del server.
    const base = iaSupabaseUrl.trim().replace(/\/+$/, '');
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) || !iaChiavePubblica.trim() || iaChiavePubblica.trim().startsWith('sb_secret')) {
      Alert.alert('☁️ Non collegato', 'Manca indirizzo o chiave pubblica. Usa SQL pronto in Supabase.');
      return;
    }
    const cfg = pulisciConfigRemota({ ...configBozza,
      version: Math.max(configBozza.version, configRemota.version + 1) });
    setConfigBozza(cfg); setConfigInCorso(true);
    try {
      const risposta = await fetchConTimeout(`${base}/rest/v1/app_config`, {
        method: 'POST',
        headers: { apikey: iaChiavePubblica.trim(),
          Authorization: `Bearer ${iaChiavePubblica.trim()}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ id: 'paga-pegno', version: cfg.version, config: cfg }),
      }, 10000, `pubblica-config-${Date.now()}`);
      if (!risposta.ok) {
        const testo = pulisciTestoErrore(await risposta.text().catch(() => ''));
        setConfigStato(`🔒 Server ha rifiutato la scrittura (HTTP ${risposta.status}). Pubblica con SQL in Supabase: è la via sicura.`);
        Alert.alert('🔒 Non pubblicato', `Il server ha detto no (HTTP ${risposta.status}) ${testo}. Usa “Prepara SQL” e incollalo in Supabase.`);
        return;
      }
      setConfigRemota(cfg);
      setConfigStato(`✅ Config v${cfg.version} pubblicata sul server davvero.`);
      Alert.alert('✅ Pubblicata', `Config v${cfg.version} sul server. I telefoni la scaricano all’apertura.`);
    } catch (e: any) {
      setConfigStato(`⚠️ Pubblicazione non riuscita: ${pulisciTestoErrore(e?.message || e)}`);
      Alert.alert('⚠️ Non pubblicato', 'Rete o server non raggiungibile. Usa SQL in Supabase.');
    } finally { setConfigInCorso(false); }
  }
  async function inviaTelemetria() {
    if (!telemetriaConsenso) {
      Alert.alert('🔒 Consenso spento', 'Accendi il consenso privacy per inviare dati anonimi.');
      return;
    }
    const endpoint = telemetriaEndpoint.trim();
    if (!/^https:\/\//i.test(endpoint)) {
      setTelemetriaStato('Anteprima: nessun endpoint configurato dal creatore. Dati solo sul telefono.');
      Alert.alert('📊 Anteprima', 'Il creatore deve mettere un endpoint https nell’area creatore. Niente inviato.');
      return;
    }
    if (offlineMode) {
      setTelemetriaStato(`✈️ Offline: ${codaTelemetria.length} eventi in coda locale.`);
      return;
    }
    try {
      const risposta = await fetchConTimeout(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app: 'paga-pegno', versione: APP_VERSION,
          inviato: Date.now(), aggregati: analytics,
          eventi: codaTelemetria, errori: erroriLocali }),
      }, 10000);
      if (!risposta.ok) throw new Error(`HTTP ${risposta.status}`);
      setCodaTelemetria([]);
      setTelemetriaStato(`✅ Telemetria anonima inviata davvero (${new Date().toLocaleTimeString('it-IT')}).`);
    } catch (e: any) {
      setTelemetriaStato(`⚠️ Invio non riuscito (${pulisciTestoErrore(e?.message || e)}): eventi restano in coda.`);
    }
  }

  async function creaCodiceBackup() {
    const payload = { app: 'paga-pegno', versione: APP_VERSION, creato: Date.now(),
      players, partita, filtroHome, customObblighi, mazziPersonalizzati, cartePersonalizzate, dailyDone, statistichePersonali, segnalazioni, analytics,
      premiumTrialStart, premiumRewardUntil, diceStyleId, backgroundId };
    const testo = JSON.stringify(payload);
    if (backupPassword.trim().length >= 4) {
      setBackupCodice(await cifraBackup(testo, backupPassword.trim()));
      accodaAzione('backup-cifrato-creato', APP_VERSION);
      Alert.alert('🔐 Backup cifrato pronto', 'Serve la stessa password per ripristinarlo. Non perderla.');
    } else {
      setBackupCodice(codificaBackup(testo));
      accodaAzione('backup-creato', APP_VERSION);
      Alert.alert('☁️ Codice backup pronto', 'Senza password è solo codificato, non cifrato. Metti una password per cifrarlo.');
    }
  }
  async function importaCodiceBackup() {
    try {
      const grezzo = importCodice.trim();
      const testo = grezzo.startsWith('PPENC1.')
        ? await decifraBackup(grezzo, backupPassword.trim())
        : decodificaBackup(grezzo);
      const data = JSON.parse(testo);
      if (!data || data.app !== 'paga-pegno' || !Array.isArray(data.players) || !data.players.length) {
        throw new Error('non valido');
      }
      Alert.alert('Ripristinare backup?', 'Profili e partita attuali vengono sostituiti dal backup.', [
        { text: 'No', style: 'cancel' },
        { text: 'Sì, ripristina', onPress: () => {
          setPlayers(data.players.map((pl: any, i: number) => ({ ...nuovoGiocatore(pl.name || 'Giocatore', i), ...pl,
            shots: Math.min(MAX_SHOT, Math.max(0, Math.floor(pl.shots) || 0)) })));
          if (data.partita && typeof data.partita === 'object') setPartita({ ...data.partita, giocoId: CATALOGO_GIOCHI.some((g) => g.id === data.partita.giocoId) ? data.partita.giocoId : 'ruota' });
          if (Array.isArray(data.customObblighi)) {
            setCustomObblighi(data.customObblighi.filter((o: any) => o && !testoObbligoVietato(String(o.text || ''))));
          }
          {
            const mazziPuliti = pulisciMazzi(data.mazziPersonalizzati);
            setMazziPersonalizzati(mazziPuliti);
            setCartePersonalizzate(pulisciCarte(data.cartePersonalizzate, mazziPuliti));
          }
          if (data.dailyDone && typeof data.dailyDone === 'object') setDailyDone(data.dailyDone);
          if (data.statistichePersonali) setStatistichePersonali(pulisciStatistiche(data.statistichePersonali));
          if (data.analytics) setAnalytics({ ...ANALYTICS_VUOTI, ...data.analytics, modalita: Object.fromEntries(Object.entries(data.analytics.modalita || {}).filter(([k]) => CATALOGO_GIOCHI.some((g) => g.id === k))) });
          setImportCodice('');
          Alert.alert('✅ Backup ripristinato', 'Profili, punti e partita sono tornati.');
        } },
      ]);
    } catch (e) {
      Alert.alert('Codice non valido', 'Controlla codice e password del backup cifrato.');
    }
  }
  function salvaCloudAnteprima() {
    accodaAzione('cloud-save', cloudAttivo ? 'anteprima attiva' : 'anteprima spenta');
    if (!cloudAttivo) {
      Alert.alert('☁️ Cloud spento', 'Il creatore può accendere l’anteprima cloud. Intanto usa il codice backup.');
      return;
    }
    if (!iaSupabaseUrl.trim() || !iaChiavePubblica.trim() || iaChiavePubblica.trim().startsWith('sb_secret')) {
      Alert.alert('☁️ Cloud non collegato', 'Manca indirizzo o chiave pubblica nell’area creatore. Nessun finto salvataggio.');
      return;
    }
    Alert.alert('☁️ Anteprima cloud pronta',
      'Payload pronto e messo in coda. Manca ancora tabella/regole cloud sul server: non dico salvato finché non è vero.');
  }

  const rigaMenu = (
    emoji: string, nome: string, descrizione: string,
    onPress: () => void, badge = 0,
  ) => (
    <Pressable
      key={nome}
      style={({ pressed }) => [styles.menuRiga, notteAttiva && styles.menuRigaNotte,
        { transform: [{ scale: pressed ? 0.98 : 1 }], opacity: pressed ? 0.9 : 1 }]}
      onPress={onPress}
      hitSlop={4}
      accessibilityLabel={nome}
      accessibilityRole="button"
    >
      <Text style={styles.menuEmoji}>{emoji}</Text>
      <View style={styles.flex}>
        <Text style={[styles.menuNome, notteAttiva && styles.testoNotte]}>{nome}</Text>
        {!!descrizione && (
          <Text style={[styles.menuDescrizione, notteAttiva && styles.piccoloNotte]}>{descrizione}</Text>
        )}
      </View>
      {badge > 0 && (
        <View style={styles.menuBadge}><Text style={styles.gameBadgeText}>{badge}</Text></View>
      )}
      <Text style={styles.menuFreccia}>›</Text>
    </Pressable>
  );
  const vociSezione = (id: Screen) =>
    (SEZIONI_MENU.find((x) => x.id === id)?.voci || []).map((v) =>
      rigaMenu(v.emoji, v.nome, v.descrizione, () => setScreen(v.screen),
        v.screen === 'amici' ? notificheNonLette : 0));


  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: altoContrasto ? '#000000' : notteAttiva ? '#12122B' : sfondoApp.root }]}
      onTouchStart={registraAttivita}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <StatusBar style="light" />
        {screen === 'casa' ? (
          <View>
            <View style={styles.gameTopBar}>
              <Pressable onPress={() => setScreen('mascotte')} accessibilityLabel="Parla col Dado Maranza" accessibilityRole="button">
                <DadoVivo size={58} faccia={dadoFace} urgente={dadoUrgente} />
              </Pressable>
              <View style={styles.flex}>
                <Text style={styles.topBarTitle}>Paga Pegno!</Text>
                <Text style={styles.topBarSub}>Chi perde paga pegno!</Text>
              </View>
              <View style={styles.topBarActions}>
              <Pressable onPress={() => setScreen('profilo')} style={styles.topBarBtn}
                accessibilityLabel="Apri il Profilo" accessibilityRole="button">
                <Text style={styles.topBarBtnEmoji}>🪪</Text>
                <Text style={styles.topBarBtnText}>Profilo</Text>
              </Pressable>
              <Pressable onPress={() => setScreen('impostazioni')} style={styles.topBarBtn}
                accessibilityLabel="Apri le Impostazioni" accessibilityRole="button">
                <Text style={styles.topBarBtnEmoji}>⚙️</Text>
                <Text style={styles.topBarBtnText}>Impost.</Text>
              </Pressable>
              </View>
            </View>
            {(ascoltoAttivo || ascoltoVuoleRef.current) && (
              <Pressable onPress={() => spegniAscolto()} style={styles.ascoltoSpia}
                accessibilityLabel="Il dado sta ascoltando. Tocca per spegnere subito il microfono">
                <Text style={styles.ascoltoSpiaText}>
                  🔴🎙️ IL DADO STA ASCOLTANDO · tocca qui per spegnere subito
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View>
            {/* Header unico: Indietro alla sezione, titolo, ingranaggio */}
            <View style={[styles.navHeader, notteAttiva && styles.navHeaderNotte]}>
              <Pressable
                style={({ pressed }) => [styles.navBack, { transform: [{ scale: pressed ? 0.95 : 1 }] }]}
                onPress={() => setScreen(partita && CATALOGO_GIOCHI.some((g) => g.id === screen) ? 'partita' : GENITORE_SCHERMATA[screen])}
                accessibilityLabel={`Indietro a ${partita && CATALOGO_GIOCHI.some((g) => g.id === screen) ? 'Partita' : TITOLI_SCHERMATA[GENITORE_SCHERMATA[screen]]}`}
                accessibilityRole="button"
              >
                <Text style={styles.navBackText}>← {partita && CATALOGO_GIOCHI.some((g) => g.id === screen) ? 'Partita' : TITOLI_SCHERMATA[GENITORE_SCHERMATA[screen]]}</Text>
              </Pressable>
              <Text style={styles.navTitle} numberOfLines={1}>{TITOLI_SCHERMATA[screen]}</Text>
              <View style={styles.topBarActions}>
              <Pressable onPress={() => setScreen('profilo')}
                style={[styles.topBarBtn, screen === 'profilo' && styles.topBarBtnActive]}
                accessibilityLabel="Apri il Profilo" accessibilityRole="button">
                <Text style={styles.topBarBtnEmoji}>🪪</Text>
                <Text style={styles.topBarBtnText}>Profilo</Text>
              </Pressable>
              <Pressable onPress={() => setScreen('impostazioni')}
                style={[styles.topBarBtn, screen === 'impostazioni' && styles.topBarBtnActive]}
                accessibilityLabel="Apri le Impostazioni" accessibilityRole="button">
                <Text style={styles.topBarBtnEmoji}>⚙️</Text>
                <Text style={styles.topBarBtnText}>Impost.</Text>
              </Pressable>
              </View>
            </View>
            {(ascoltoAttivo || ascoltoVuoleRef.current) && (
              <Pressable
                onPress={() => spegniAscolto()}
                style={styles.ascoltoSpia}
                accessibilityLabel="Il dado sta ascoltando. Tocca per spegnere subito il microfono"
              >
                <Text style={styles.ascoltoSpiaText}>
                  🔴🎙️ IL DADO STA ASCOLTANDO · tocca qui per spegnere subito
                </Text>
              </Pressable>
            )}
          </View>
        )}

        {!!partita && !['casa', 'pre-partita', 'partita', 'riepilogo', 'modalita'].includes(screen) && (
          <View style={styles.partitaBar}>
            <Text style={styles.partitaBarText}>
              🎮 Round {Math.min(partita.round, configRemota.rounds)}/{configRemota.rounds} · Tocca a {giocatoreTurno()?.name || ''} · 🔥 {partita.strisce[giocatoreTurno()?.id || ''] || 0} ({testoMoltiplicatore(partita.strisce[giocatoreTurno()?.id || ''] || 0, configRemota)})
            </Text>
            <View style={styles.row}>
              <Pressable style={[styles.tab, styles.tabActive]} onPress={() => setScreen('partita')} accessibilityRole="button">
                <Text style={styles.tabText}>🎮 Partita</Text>
              </Pressable>
              <Pressable style={styles.tab} onPress={passaTurno} accessibilityRole="button">
                <Text style={styles.tabText}>⏭ Passa</Text>
              </Pressable>
              <Pressable style={styles.tab} onPress={() => partita && chiudiPartita(partita)} accessibilityRole="button">
                <Text style={styles.tabText}>🏁 Fine</Text>
              </Pressable>
            </View>
          </View>
        )}

        {screen === 'casa' && (
          <Animated.View style={{ opacity: entrata, transform: [{ translateY: entrata.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>
            {/* Home a piramide 0.4.0: filtro rapido in alto, tre
                blocchi visivi, azione immediata in evidenza. */}
            <View style={styles.filtroRow}>
              {([
                ['family', '🧸 Family', 'Per tutti, zero alcol'],
                ['serata', '🎉 Serata', 'Party con gli amici'],
              ] as ['family' | 'serata', string, string][]).map(([id, nome, sotto]) => (
                <Pressable key={id}
                  style={[styles.filtroBtn, filtroAttivo === id && styles.filtroBtnAttivo]}
                  onPress={() => {
                    if (kidsMode && id === 'serata') {
                      Alert.alert('🧸 Family attivo', 'Modalità bambini attiva: solo giochi Family, zero alcol.');
                      return;
                    }
                    setFiltroHome(id);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: filtroAttivo === id }}>
                  <Text style={[styles.filtroNome, filtroAttivo === id && styles.filtroNomeAttivo]}>{nome}</Text>
                  <Text style={[styles.filtroSotto, filtroAttivo === id && styles.filtroNomeAttivo]}>{sotto}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo="⚡ SFIDA RAPIDA · subito in azione" colori={['#FF2E88', '#8E24AA']}
              onPress={giocaVeloce} />
            {BLOCCHI_HOME.map((blocco) => {
              const giochiBlocco = giochiPiramide.filter((g) => g.blocco === blocco.id);
              if (!giochiBlocco.length) return null;
              return (
                <View key={blocco.id}>
                  <Text style={[styles.sezioneTitoloHome, notteAttiva && styles.titoloNotte]}>
                    {blocco.emoji} {blocco.nome} · {blocco.sotto}
                  </Text>
                  <View style={styles.homeGrid}>
                    {giochiBlocco.map((g) => (
                      <Pressable key={g.id}
                        style={({ pressed }) => [styles.homeTile,
                          { backgroundColor: g.colori[0], borderColor: 'rgba(255,255,255,0.65)', borderBottomColor: g.colori[1] },
                          { transform: [{ scale: pressed ? 0.96 : 1 }], opacity: pressed ? 0.92 : 1 }]}
                        onPress={() => apriPrePartita(g.id)}
                        accessibilityLabel={`${g.nome}, ${blocco.nome}`}
                        accessibilityRole="button">
                        <View style={styles.tileGloss} /><View style={styles.tileCerchio1} /><View style={styles.tileCerchio2} />
                        <View style={styles.tileGloss} /><View style={styles.tileCerchio1} /><View style={styles.tileCerchio2} />
                  <View style={styles.homeTileIcon}><Text style={styles.homeTileEmoji}>{g.emoji}</Text></View>
                        <Text style={[styles.homeTileNome, styles.homeTileNomeVivo]}>{g.nome}</Text>
                        <View style={styles.homeTilePlay}><Text style={styles.homeTilePlayText}>▶ GIOCA</Text></View>
                      </Pressable>
                    ))}
                  </View>
                </View>
              );
            })}
            {filtroAttivo === 'serata' ? (
              <Bottone testo="👑 Ruota della vergogna" colori={['#FF8F00', '#E65100']}
                onPress={() => apriPrePartita('vergogna')} />
            ) : (
              <Bottone testo="🧸 Giochi dolci per la famiglia" colori={['#26A69A', '#004D40']}
                onPress={() => apriPrePartita('bambini')} />
            )}
            {!!partita && (
              <Pressable style={styles.partitaBar} onPress={() => setScreen('partita')} accessibilityRole="button">
                <Text style={styles.partitaBarText}>
                  🎮 Partita in corso · Round {Math.min(partita.round, configRemota.rounds)}/{configRemota.rounds} · Tocca a {giocatoreTurno()?.name || ''} · 🔥 {partita.strisce[giocatoreTurno()?.id || ''] || 0} ({testoMoltiplicatore(partita.strisce[giocatoreTurno()?.id || ''] || 0, configRemota)}) · Tocca per continuare
                </Text>
              </Pressable>
            )}

            {!!configRemota.announcement
              && annuncioVistoVersione !== configRemota.version && (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📣 Novità</Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{configRemota.announcement}</Text>
                <Bottone testo="✅ Ho capito" colori={['#43A047', '#1B5E20']} piccolo
                  onPress={() => setAnnuncioVistoVersione(configRemota.version)} />
              </View>
            )}
            <Text style={[styles.sezioneTitoloHome, notteAttiva && styles.titoloNotte]}>Altro</Text>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎯 Missioni di oggi</Text>
              {([
                ['🌅 Sfida del giorno', sfidaGiornoPronta ? 0 : 1, 1, 'sfida-giornaliera'],
                ['🏅 Vinci partite', Math.min(3, selected?.wins || 0), 3, 'modalita'],
                ['⭐ Guadagna 500 punti', Math.min(500, moneteSerataHome), 500, 'classifica'],
              ] as [string, number, number, Screen][]).map(([nome, val, max, dest]) => (
                <Pressable key={nome} onPress={() => setScreen(dest)} accessibilityRole="button" style={{marginBottom:10}}>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{nome} · {val}/{max} {val>=max?'✅':''}</Text>
                  <View style={styles.progressTrack}><View style={[styles.progressFill,{width:`${Math.round(val/max*100)}%`,backgroundColor:'#43A047'}]} /></View>
                </Pressable>
              ))}
            </View>
            <View style={styles.homeGrid}>
              {([
                ['amici','👥','Amici','Inviti e notifiche','#039BE5'],
                ['negozio','🏪','Negozio','Dorsi e tabelloni','#FB8C00'],
                ['personalizza','🎨','Collezione','Dadi e sfondi','#8E24AA'],
                ['classifica','🏆','Classifica','Globale e amici','#F9A825'],
              ] as [Screen,string,string,string,string][]).map(([dest,emoji,nome,sotto,colore])=>(
                <Pressable key={dest} style={[styles.homeTile, { backgroundColor: colore, borderColor: 'rgba(255,255,255,0.65)', borderBottomColor: 'rgba(0,0,0,0.35)' }]} onPress={()=>setScreen(dest)} accessibilityRole="button">
                  <View style={styles.homeTileIcon}><Text style={styles.homeTileEmoji}>{emoji}</Text></View>
                  <Text style={[styles.homeTileNome, styles.homeTileNomeVivo]}>{nome}</Text>
                  <Text style={styles.homeTileSottoVivo}>{sotto}</Text>
                </Pressable>))}
            </View>
            {SEZIONI_MENU.map((sez) => rigaMenu(
              sez.emoji, sez.nome, sez.descrizione, () => setScreen(sez.id),
              sez.id === 'premi' ? premiPronti : sez.id === 'social' ? notificheNonLette : 0,
            ))}
          </Animated.View>
        )}

        {screen === 'pre-partita' && (() => {
          const g = giocoCatalogo(preGiocoId);
          return (
            <View>
              <View style={[styles.card, styles.tavoloGioco]}>
                <Text style={styles.tavoloEmoji}>{g.emoji}</Text>
                <Text style={styles.tavoloTurno}>{g.nome}</Text>
                <Text style={styles.tavoloSub}>
                  {BLOCCHI_HOME.find((b) => b.id === g.blocco)?.emoji} {BLOCCHI_HOME.find((b) => b.id === g.blocco)?.nome} · {filtroAttivo === 'family' ? '🧸 Family' : '🎉 Serata'}
                </Text>
              </View>
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📜 Regole</Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{g.regole}</Text>
                {!!configRemota.rulesText && (
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>📣 {configRemota.rulesText}</Text>
                )}
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  🎮 {configRemota.rounds} round · 👥 {players.map((pl) => pl.name).join(', ')}
                </Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  ⭐ Vinci round: {configRemota.points.roundBase} punti x moltiplicatore striscia 🔥 (x1 → x{String(configRemota.points.streakMax).replace('.', ',')}). Sconfitta: striscia a zero.
                </Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>1️⃣ A turno giocate il round · 2️⃣ Vinci = punti x striscia 🔥 · 3️⃣ Perdi = penalità, riscatto o passa</Text>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  ⏭ Passa sempre possibile · 🙅 Rifiuti un obbligo? Riscatto lampo · 🚫 Mai punti per bere · Allergie e non beve: sempre rispettati · Max {MAX_SHOT} shot
                </Text>
              </View>
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🃏 Mazzi di carte</Text>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Tocca un mazzo per accenderlo o spegnerlo. Carte vostre in gioco ora: {carteInGioco.length}. Salvate sul telefono.
                </Text>
                <View style={styles.row}>
                  {mazziPersonalizzati.filter((m) => !m.nascosto
                    && (filtroAttivo === 'family' ? m.categoria === 'family' : m.categoria !== 'family')).map((m) => (
                    <Pressable key={m.id}
                      style={[styles.tab, m.attivo && styles.tabActive]}
                      accessibilityRole="button"
                      accessibilityLabel={`Mazzo ${m.nome} ${m.attivo ? 'attivo' : 'spento'}`}
                      onPress={() => setMazziPersonalizzati((prev) => prev.map((x) => (
                        x.id === m.id ? { ...x, attivo: !x.attivo } : x)))}>
                      <Text style={styles.tabText}>{m.attivo ? '✅' : '⏸'} {m.emoji} {m.nome} · {cartePersonalizzate.filter((c) => c.mazzoId === m.id && !c.nascosta).length}</Text>
                    </Pressable>
                  ))}
                </View>
                <Bottone testo="➕ Aggiungi carta al volo" colori={['#00897B', '#004D40']} piccolo
                  onPress={() => aggiungiCartaAlVolo(filtroAttivo === 'family' ? 'family' : 'serata')} />
                <Bottone testo="🃏 Gestisci mazzi" colori={['#6A1B9A', '#311B92']} piccolo
                  onPress={() => setScreen('mazzi')} />
              </View>
              <Bottone testo="▶️ AVVIA PARTITA" colori={g.colori} onPress={() => avviaPartita(g.id)} />
              <Bottone testo="🔀 Cambia modalità" colori={['#0277BD', '#01579B']} piccolo
                onPress={() => setScreen('modalita')} />
              <Bottone testo="🎮 Cambia gioco" colori={['#6A1B9A', '#311B92']} piccolo
                onPress={() => setScreen('giochi')} />
            </View>
          );
        })()}

        {screen === 'partita' && (() => {
          if (!partita) {
            return (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎮 Nessuna partita</Text>
                <Bottone testo="⚡ Sfida rapida" colori={['#E53935', '#B71C1C']} onPress={giocaVeloce} />
              </View>
            );
          }
          const g = giocoCatalogo(partita.giocoId);
          const chi = giocatoreTurno();
          const striscia = chi ? partita.strisce[chi.id] || 0 : 0;
          const chiPenalita = penalita ? players.find((pl) => pl.id === penalita.playerId) : undefined;
          return (
            <View>
              <View style={[styles.card, styles.tavoloGioco]}>
                <Text style={styles.tavoloEmoji}>{g.emoji}</Text>
                <Text style={styles.tavoloTurno}>Round {Math.min(partita.round, configRemota.rounds)}/{configRemota.rounds}</Text>
                <View style={[styles.progressTrack, { alignSelf: 'stretch' }]}>
                  <View style={[styles.progressFill, { width: `${Math.round(Math.min(partita.round, configRemota.rounds) / configRemota.rounds * 100)}%`, backgroundColor: '#FFCA28' }]} />
                </View>
                <Text style={styles.tavoloSub}>
                  ▶️ Tocca a {chi?.name || 'giocatore'} · 🔥 Striscia {striscia} · Moltiplicatore {testoMoltiplicatore(striscia, configRemota)} · Vinci: {Math.round(configRemota.points.roundBase * moltiplicatoreStriscia(striscia, configRemota))} punti
                </Text>
              </View>
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>⭐ Punti partita</Text>
                {players.map((pl) => (
                  <Text key={pl.id} style={[styles.text, notteAttiva && styles.testoNotte]}>
                    {pl.id === chi?.id ? '▶️' : '·'} {pl.name}: {partita.punti[pl.id] || 0} punti · 🔥 {partita.strisce[pl.id] || 0} ({testoMoltiplicatore(partita.strisce[pl.id] || 0, configRemota)}){partita.bonusUsati[pl.id] ? ' · ⭐ bonus usato' : ''}
                  </Text>
                ))}
              </View>
              {!!sorpresa && (
                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>{sorpresa.emoji} Sorpresa dal vivo · {sorpresa.titolo}</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{sorpresa.testo}</Text>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>⏭ Passa sempre · 🥤 Brindisi solo acqua · Nessuno deve bere alcol</Text>
                  <Bottone testo="✅ Sorpresa fatta" colori={['#43A047', '#1B5E20']} onPress={() => chiudiSorpresa(true)} />
                  <Bottone testo="⏭ Passa sorpresa" colori={['#78909C', '#455A64']} piccolo onPress={() => chiudiSorpresa(false)} />
                </View>
              )}
              {!!penalita && (
                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>
                    {penalita.fase === 'riscatto' ? '⚡ Riscatto lampo' : penalita.tipo === 'vergogna' ? '👑 Ruota della vergogna' : penalita.tipo === 'segreto' ? '🕵️ Obbligo segreto' : '😜 Penalità'} · {chiPenalita?.name || ''}
                  </Text>
                  <Text style={styles.timerGrande}>⏱ {penalita.secondi}s</Text>
                  {penalita.fase === 'riscatto' ? (
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>⚡ {penalita.sfidaLampo}</Text>
                  ) : penalita.tipo === 'segreto' && !penalitaMostra ? (
                    <View>
                      <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🤫 Solo {chiPenalita?.name || 'lui'} guarda. Gli altri indovinano.</Text>
                      <Bottone testo="👀 Mostra solo a me" colori={['#37474F', '#102027']} piccolo
                        onPress={() => setPenalitaMostra(true)} />
                    </View>
                  ) : (
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{penalita.testo}</Text>
                  )}
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    ⏭ Passa sempre, senza punizione · 🚫 Mai bere come penalità
                  </Text>
                  <Bottone testo="📸 Foto/clip penalità · solo col consenso" colori={['#8E24AA', '#4A148C']} piccolo
                    onPress={condividiFotoClipPenalita} />
                  {penalita.fase === 'riscatto' ? (
                    <View>
                      <Bottone testo="✅ Riscatto fatto · niente penalità" colori={['#43A047', '#1B5E20']}
                        onPress={() => risolviPenalita('riscatto')} />
                      <Bottone testo="⏭ Passa" colori={['#78909C', '#455A64']} piccolo
                        onPress={() => risolviPenalita('passa')} />
                    </View>
                  ) : (
                    <View>
                      <Bottone testo="✅ Obbligo fatto" colori={['#43A047', '#1B5E20']}
                        onPress={() => risolviPenalita('fatto')} />
                      <Bottone testo="🙅 Rifiuto · riscatto lampo" colori={['#FB8C00', '#E65100']}
                        onPress={rifiutaPenalita} />
                      <Bottone testo="⏭ Passa" colori={['#78909C', '#455A64']} piccolo
                        onPress={() => risolviPenalita('passa')} />
                      <View style={styles.row}>
                        <Pressable style={[styles.tab, penalita.tipo === 'obbligo' && styles.tabActive]}
                          onPress={() => cambiaTipoPenalita('obbligo')} accessibilityRole="button">
                          <Text style={styles.tabText}>😜 Obbligo</Text>
                        </Pressable>
                        <Pressable style={[styles.tab, penalita.tipo === 'segreto' && styles.tabActive]}
                          onPress={() => cambiaTipoPenalita('segreto')} accessibilityRole="button">
                          <Text style={styles.tabText}>🕵️ Segreto</Text>
                        </Pressable>
                        {filtroAttivo === 'serata' && (
                          <Pressable style={[styles.tab, penalita.tipo === 'vergogna' && styles.tabActive]}
                            onPress={() => cambiaTipoPenalita('vergogna')} accessibilityRole="button">
                            <Text style={styles.tabText}>👑 Vergogna</Text>
                          </Pressable>
                        )}
                      </View>
                      {penalita.tipo === 'vergogna' && (
                        <Bottone testo="👑 Apri Ruota della vergogna" colori={['#FF8F00', '#E65100']} piccolo
                          onPress={() => setScreen('vergogna')} />
                      )}
                    </View>
                  )}
                </View>
              )}
              {!penalita && (
                <View>
                  <Bottone testo={`▶️ Gioca round · ${g.nome}`} colori={g.colori}
                    onPress={() => setScreen(g.id)} />
                  <Bottone testo={`🏆 ${chi?.name || 'Giocatore'} vince il round`} colori={['#43A047', '#1B5E20']}
                    onPress={vinciRound} />
                  <Bottone testo={`😜 ${chi?.name || 'Giocatore'} perde · penalità`} colori={['#E53935', '#B71C1C']}
                    onPress={perdiRound} />
                  <View style={styles.row}>
                    <Pressable style={styles.tab} onPress={passaTurno} accessibilityRole="button">
                      <Text style={styles.tabText}>⏭ Passa turno</Text>
                    </Pressable>
                    <Pressable style={styles.tab} onPress={usaBonus} accessibilityRole="button">
                      <Text style={styles.tabText}>⭐ Bonus +{configRemota.points.bonus}</Text>
                    </Pressable>
                  </View>
                  <Bottone testo={sorpreseAttive ? '🎉 Sorpresa ora' : '🎉 Sorprese spente in Impostazioni'} colori={['#8E24AA', '#4A148C']} piccolo
                    onPress={() => sorpreseAttive ? mostraSorpresa() : setScreen('impostazioni')} />
                  <Bottone testo="📤 Condividi risultato round" colori={['#039BE5', '#01579B']} piccolo
                    onPress={condividiRisultatoPartita} />
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    {offlineMode ? '✈️ Offline: azioni in coda locale' : `☁️ Coda sync: ${codaSync.length}`} · Partita salvata sul telefono
                  </Text>
                </View>
              )}
              <Bottone testo="🏁 Fine partita · riepilogo" colori={['#263238', '#000000']} piccolo
                onPress={() => chiudiPartita(partita)} />
            </View>
          );
        })()}

        {screen === 'riepilogo' && (() => {
          if (!partita) {
            return (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏁 Nessun riepilogo</Text>
                <Bottone testo="⚡ Sfida rapida" colori={['#E53935', '#B71C1C']} onPress={giocaVeloce} />
              </View>
            );
          }
          const g = giocoCatalogo(partita.giocoId);
          const classificaPartita = [...players].sort(
            (a, b) => (partita.punti[b.id] || 0) - (partita.punti[a.id] || 0));
          const vincitore = classificaPartita[0];
          return (
            <View>
              <View style={[styles.card, styles.tavoloGioco]}>
                <Text style={styles.tavoloEmoji}>🏆</Text>
                <Text style={styles.tavoloTurno}>Vince {vincitore?.name || 'giocatore'}!</Text>
                <Text style={styles.tavoloSub}>{g.emoji} {g.nome} · {vincitore ? partita.punti[vincitore.id] || 0 : 0} punti</Text>
              </View>
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>⭐ Riepilogo</Text>
                {classificaPartita.map((pl, i) => (
                  <Text key={pl.id} style={[styles.text, notteAttiva && styles.testoNotte]}>
                    {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`} {pl.name}: {partita.punti[pl.id] || 0} punti · 🔥 striscia max {partita.strisceMax[pl.id] || 0}
                  </Text>
                ))}
              </View>
              <Bottone testo="📤 Condividi risultato" colori={['#039BE5', '#01579B']}
                onPress={condividiRisultatoPartita} />
              <Bottone testo="📸 Foto/clip penalità · col consenso" colori={['#8E24AA', '#4A148C']} piccolo
                onPress={condividiFotoClipPenalita} />
              <Bottone testo="✉️ Invita un amico · codice referral" colori={['#00897B', '#004D40']} piccolo
                onPress={() => condividiInvitoReferral()} />
              <Bottone testo="🔁 Rivincita" colori={['#E53935', '#B71C1C']}
                onPress={() => avviaPartita(partita.giocoId)} />
              <Bottone testo="⚡ Nuova sfida" colori={['#0277BD', '#01579B']}
                onPress={() => { setPartita(null); setPenalita(null); setScreen('modalita'); }} />
              <Bottone testo="🏠 Home" colori={['#6A1B9A', '#311B92']} piccolo
                onPress={() => { setPartita(null); setPenalita(null); setScreen('casa'); }} />
            </View>
          );
        })()}

        {screen === 'modalita' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>🎮 Scegli la tua modalità</Text>
            <View style={[styles.card, styles.tavoloGioco]}>
              <Text style={styles.tavoloEmoji}>🃏 🎲 🏆</Text>
              <Text style={styles.tavoloTurno}>Turno di {selected ? selected.name : 'Giocatore'}</Text>
              <Text style={styles.tavoloSub}>Carte, dadi e pegno: chi perde paga.</Text>
            </View>
            <View style={styles.homeGrid}>
              {([
                ['mazzi','🃏','Mazzi di carte','Carte del gruppo','#1E88E5'],
                ['giochi','🎲','Giochi di gruppo','Tutti i giochi','#43A047'],
                ['torneo','🏆','Tornei amichevoli','Corona settimanale','#E53935'],
              ] as [Screen,string,string,string,string][]).filter(([dest]) => !configRemota.gamesDisabled.includes(dest)).map(([dest,emoji,nome,sotto,colore])=>(
                <Pressable key={dest} style={[styles.modalitaCard,{backgroundColor:colore}]} onPress={()=> dest === 'giochi' || dest === 'mazzi' ? setScreen(dest) : apriPrePartita(dest)} accessibilityRole="button">
                  <Text style={styles.modalitaEmoji}>{emoji}</Text>
                  <Text style={styles.modalitaNome}>{nome}</Text>
                  <Text style={styles.modalitaSub}>{sotto}</Text>
                </Pressable>))}
              <Pressable style={[styles.modalitaCard,{backgroundColor:'#F9A825'}]} onPress={giocaVeloce} accessibilityRole="button">
                <Text style={styles.modalitaEmoji}>⏱️</Text>
                <Text style={styles.modalitaNome}>Partita veloce</Text>
                <Text style={styles.modalitaSub}>Gioco a caso, subito</Text>
              </Pressable>
            </View>
          </View>
        )}

        {screen === 'negozio' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>🏪 Negozio</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🪙 Monete spendibili: {saldoPuntiCarte} · 💎 Punti Lega: {puntiLegaHome}</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Speciali €: anteprima bloccata, nessun pagamento adesso.</Text>
            {['🃏 Dorsi carte','🎲 Tabelloni','🎲 Dadi e sfondi'].map((cat)=>(
              <View key={cat}>
                <Text style={[styles.sezioneTitoloHome, notteAttiva && styles.titoloNotte]}>{cat}</Text>
                <View style={styles.homeGrid}>
                  {NEGOZIO.filter((x)=>x.cat===cat).map((item)=>{
                    const chiave='negozio:'+item.id;
                    const posseduto = !('monete' in item && item.monete>0) || !!livelliCarte[chiave];
                    const inUso = livelliCarte['inuso:'+cat] === NEGOZIO.indexOf(item)+1;
                    return (
                      <Pressable key={item.id} style={[styles.modalitaCard,{backgroundColor:item.colore}]}
                        accessibilityRole="button"
                        onPress={()=>{
                          if ('euro' in item) { Alert.alert('🔒 '+item.nome, item.euro+' € · Presto. Adesso nessun pagamento.'); return; }
                          if (posseduto) { setLivelliCarte((prev)=>({...prev,['inuso:'+cat]:NEGOZIO.indexOf(item)+1})); parla(item.nome+' in uso!'); return; }
                          const costo='monete' in item ? item.monete : 0;
                          if (saldoPuntiCarte < costo) { Alert.alert('🪙 Monete non bastano','Servono '+costo+' monete, ne hai '+saldoPuntiCarte+'. Gioca per guadagnarne. Mai punti per bere.'); return; }
                          Alert.alert('🏪 Compra con monete','Comprare '+item.nome+' per '+costo+' monete?',[
                            {text:'No',style:'cancel'},
                            {text:'Sì',onPress:()=>{setPuntiSpesiCarte((v)=>v+costo);setLivelliCarte((prev)=>({...prev,[chiave]:1,['inuso:'+cat]:NEGOZIO.indexOf(item)+1}));setBurst((b)=>b+1);parla(item.nome+' tuo!');}},
                          ]);
                        }}>
                        <Text style={styles.modalitaEmoji}>{item.emoji}</Text>
                        <Text style={styles.modalitaNome}>{item.nome}</Text>
                        <Text style={styles.modalitaSub}>{inUso?'✅ IN USO':posseduto?'▶️ Usa':'euro' in item?'🔒 '+item.euro+' €':item.monete+' 🪙'}</Text>
                      </Pressable>);})}
                </View>
              </View>))}
            <Bottone testo="🎨 Collezione dadi e sfondi" colori={['#6A1B9A','#311B92']} onPress={()=>setScreen('personalizza')} />
            <Bottone testo="💎 Premium VIP" colori={['#8E24AA','#4A148C']} onPress={()=>setScreen('premium')} />
          </View>
        )}

        {screen === 'serata' && (
          <View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
Modalità, giocatori, shot. Poi scegli il modo.
            </Text>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>Modalità</Text>
              <View style={styles.rowBetween}>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {kidsMode
                    ? '🧸 Bambini e famiglia: zero alcol, sempre'
                    : alcoholMode ? '🍹 Con alcol 18+ (prova creatore)' : '💧 Senza alcol gratis · 🔒 Alcol 1,99 € 18+'}
                </Text>
                <Switch
                  value={alcoholMode && !kidsMode}
                  disabled={kidsMode}
                  onValueChange={cambiaModalitaAlcol}
                />
              </View>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
🔒 Alcol a pagamento 1,99 €, solo 18+ (anteprima, nessun pagamento ora). Gratis: senza alcol. Max {MAX_SHOT} shot. Nessun premio in shot. Chi non può bere sceglie: obbligo o 3 bicchieri d’acqua.
              </Text>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>Giocatori</Text>
              {players.map((p) => (
                <View key={p.id} style={[styles.player, selectedId === p.id && styles.playerSelected]}>
                  <Pressable onPress={() => setSelectedId(p.id)}>
                    <View style={styles.profileRow}>
                      {avatarDi(p, 62)}
                      <View style={styles.flex}>
                        <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                          {selectedId === p.id ? '👉 ' : ''}{p.name} · 🥃 {p.shots}/{MAX_SHOT} · 💧 {p.water} · 🏅 {p.wins}
                        </Text>
                        {!!p.bio && <Text style={styles.bioText}>“{p.bio}”</Text>}
                        <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                          🏅 Medaglie: {medaglieDi(p).filter((m) => m.sbloccata).length}/{medaglieDi(p).length}
                          {dailyDone[p.id]?.streak ? ` · 🌅 Serie ${dailyDone[p.id].streak} giorni` : ''}
                        </Text>
                        <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                          {linguaDi(p.language).flag} Parla {linguaDi(p.language).nome} ({linguaDi(p.language).nativo})
                          {p.city ? ` · 🏙️ ${p.city}` : ''}
                          {p.country ? ` · 🌍 ${p.country}` : ''}
                          {p.showBirthDate && etaDaDataNascita(p.birthDate) !== null
                            ? ` · 🎂 ${etaDaDataNascita(p.birthDate)} anni` : ''}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                  <Text style={styles.chatLabel}>Foto e bio di {p.name}</Text>
                  <View style={styles.row}>
                    <Bottone testo="📷 Scegli foto profilo" colori={['#039BE5', '#01579B']} piccolo
                      onPress={() => scegliFotoProfilo(p)} />
                    {!!p.photo && (
                      <Bottone testo="Togli foto" colori={['#78909C', '#455A64']} piccolo
                        onPress={() => aggiorna(p.id, { photo: '' })} />
                    )}
                  </View>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Oppure avatar emoji e colore:</Text>
                  <View style={styles.row}>
                    {AVATAR_EMOJI.map((e) => (
                      <Pressable
                        key={e}
                        style={[styles.avatarPick, p.avatarEmoji === e && styles.avatarPickActive]}
                        onPress={() => aggiorna(p.id, { avatarEmoji: e })}
                      >
                        <Text style={styles.avatarPickText}>{e}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.row}>
                    {AVATAR_COLORI.map((c) => (
                      <Pressable
                        key={c}
                        style={[
                          styles.colorPick,
                          { backgroundColor: c },
                          p.avatarColor === c && styles.colorPickActive,
                        ]}
                        onPress={() => aggiorna(p.id, { avatarColor: c })}
                      />
                    ))}
                  </View>
                  <TextInput
                    style={[styles.input, notteAttiva && styles.inputNotte]}
                    placeholder={`Bio breve di ${p.name} (es. Re della serata)`}
                    value={p.bio}
                    maxLength={BIO_MAX}
                    onChangeText={(t) => aggiorna(p.id, { bio: t.slice(0, BIO_MAX) })}
                  />
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    Foto e bio: solo su questo telefono.
                  </Text>
                  <Text style={styles.chatLabel}>🌍 Lingua di {p.name} (online)</Text>
                  <View style={styles.row}>
                    {LINGUE.map((l) => (
                      <Pressable
                        key={l.code}
                        style={[styles.langChip, p.language === l.code && styles.langChipActive]}
                        onPress={() => {
                          aggiorna(p.id, { language: l.code });
                          if (p.id === selectedId) setAppLanguage(l.code);
                        }}
                      >
                        <Text style={styles.langChipText}>{l.flag} {l.nome}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{p.drinks ? '🍹 Beve' : '💧 Non vuole bere'}</Text>
                    <Switch value={p.drinks} onValueChange={(v) => aggiorna(p.id, { drinks: v })} />
                  </View>
                  <TextInput
                    style={[styles.input, notteAttiva && styles.inputNotte]}
                    placeholder="Allergie (es. noci, lattosio) — vuoto se nessuna"
                    value={p.allergies}
                    onChangeText={(t) => aggiorna(p.id, { allergies: t })}
                  />
                  {players.length > 2 && (
                    <Pressable onPress={() => {
                      const rimasti = players.filter((x) => x.id !== p.id);
                      setPlayers(rimasti);
                      if (selectedId === p.id && rimasti[0]) setSelectedId(rimasti[0].id);
                      if (chatAuthorId === p.id && rimasti[0]) setChatAuthorId(rimasti[0].id);
                    }}>
                      <Text style={styles.remove}>Togli giocatore</Text>
                    </Pressable>
                  )}
                </View>
              ))}
              <View style={styles.row}>
                <TextInput
                  style={[styles.input, styles.flex]}
                  placeholder="Nome nuovo giocatore"
                  value={newName}
                  onChangeText={setNewName}
                />
                <Bottone testo="Aggiungi" colori={['#43A047', '#1B5E20']} onPress={aggiungiGiocatore} piccolo />
              </View>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>Shot e penitenza</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Giocatore scelto: {selected ? selected.name : '-'}</Text>
              {!!daFrenare && (
                <Text style={styles.freno}>
                  💧 {selected?.name} ha bevuto di più: acqua e pausa.
                </Text>
              )}
              <Bottone testo="🥃 Beve lo shot" colori={['#E53935', '#B71C1C']} onPress={daiShot} />
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Non può bere lo shot? Penitenza a scelta:</Text>
              <Bottone testo="🎡 Obbligo scelto dall’app" colori={['#8E24AA', '#4A148C']} onPress={() => giraRuota()} />
              <Bottone testo="💧 3 bicchieri grandi d’acqua" colori={['#039BE5', '#01579B']} onPress={penitenzaAcqua} />
              {bloccoObbligo}
            </View>
            <Text style={[styles.sezioneTitoloHome, notteAttiva && styles.titoloNotte]}>Modi di serata</Text>
            {vociSezione('serata')}
            {rigaMenu('😂', 'Battuta comica', messaggio, battuta)}
          </View>
        )}

        {screen === 'sfide' && (
          <View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Punti Lega veri. Mai punti per bere.
            </Text>
            {vociSezione('sfide')}
          </View>
        )}

        {screen === 'social' && (
          <View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Amici, online e gruppi.
            </Text>
            {vociSezione('social')}
          </View>
        )}

        {screen === 'premi' && (
          <View>
            <Text style={styles.gameChestsTitle}>🎁 Premi di oggi: tocca un forziere</Text>
            <View style={styles.gameChestsRow}>
              {forzieriHome.map((f) => (
                <Pressable
                  key={f.nome}
                  style={({ pressed }) => [styles.gameChest, !f.pronto && styles.gameChestDone, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
                  onPress={() => setScreen(f.screen)}
                  accessibilityLabel={`${f.nome}: ${f.pronto ? 'premio pronto da aprire' : 'già fatto oggi'}`}
                  accessibilityRole="button"
                >
                  <View style={[styles.gameChestRibbon, !f.pronto && styles.gameChestRibbonDone]}>
                    <Text style={styles.gameChestRibbonText}>{f.pronto ? 'Tocca per aprire' : 'Fatto oggi ✅'}</Text>
                  </View>
                  <Text style={styles.gameChestEmoji}>{f.pronto ? '🧰' : '📦'}</Text>
                  <Text style={styles.gameChestIcon}>{f.emoji}</Text>
                  <Text style={styles.gameChestName}>{f.nome}</Text>
                  <Text style={styles.gameChestWhen}>{f.pronto ? 'Pronto ora!' : 'Torna domani'}</Text>
                  {f.pronto && <View style={styles.gameBadge}><Text style={styles.gameBadgeText}>1</Text></View>}
                </Pressable>
              ))}
            </View>
            <Text style={[styles.sezioneTitoloHome, notteAttiva && styles.titoloNotte]}>Premi e Premium</Text>
            {vociSezione('premi')}
            {spazioPubblicita}
          </View>
        )}


        {screen === 'sistema' && (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>☁️ Salvataggi e rete</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                {offlineMode ? '✈️ Offline/Aereo attivo' : '📶 Online'} · Coda: {codaSync.length} azioni
              </Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>{syncStato}</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>⚡ Realtime: {realtimeStato}</Text>
              <Bottone testo={offlineMode ? '📶 Spegni Offline' : '✈️ Accendi Offline'} colori={['#0277BD', '#01579B']} piccolo
                onPress={() => setOfflineMode(!offlineMode)} />
              <Bottone testo="🔄 Sincronizza coda" colori={['#43A047', '#1B5E20']} piccolo onPress={sincronizzaOra} />
              {!!partita && !partita.premiata && (
                <Bottone testo={`▶️ Riprendi partita · Round ${partita.round}/${configRemota.rounds}`} colori={['#E53935', '#B71C1C']}
                  onPress={() => setScreen('partita')} />
              )}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>👥 Profili salvati</Text>
              {players.map((pl) => (
                <Text key={pl.id} style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {pl.avatarEmoji} {pl.name}: 🏆 {pl.wins} vittorie · 😜 {pl.obblighiFatti} obblighi · 🚩 {pl.chatReports || 0} segnalazioni · ⚠️ {pl.chatWarnings || 0}/3{pl.chatBanned ? ' · 🚫 ban' : ''}
                </Text>
              ))}
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Punti, penalità e statistiche restano sul telefono e nel codice backup.
              </Text>
              <Bottone testo="☁️ Salva cloud (anteprima)" colori={['#6A1B9A', '#311B92']} piccolo onPress={salvaCloudAnteprima} />
              <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} value={backupPassword}
                onChangeText={setBackupPassword} secureTextEntry autoCapitalize="none" autoCorrect={false}
                placeholder="Password backup (min 4, per cifrare)" placeholderTextColor={notteAttiva ? '#B0BEC5' : '#78909C'} />
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Con password: backup cifrato. Senza: solo codificato.</Text>
              <Bottone testo="🔐 Crea codice backup" colori={['#FB8C00', '#E65100']} piccolo onPress={creaCodiceBackup} />
              {!!backupCodice && (
                <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} value={backupCodice}
                  multiline selectTextOnFocus />
              )}
              <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} value={importCodice}
                onChangeText={setImportCodice} multiline placeholder="Incolla codice backup" autoCapitalize="none" autoCorrect={false} />
              <Bottone testo="♻️ Ripristina da codice" colori={['#00897B', '#004D40']} piccolo onPress={importaCodiceBackup} />
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🛡️ Sicurezza contenuti</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Filtro forte su obblighi vostri e chat. Ban al terzo avviso. Segnalazioni salvate qui.
              </Text>
              {players.map((pl) => (
                <View key={pl.id} style={styles.row}>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{pl.name}</Text>
                  <Pressable style={styles.tab} onPress={() => segnalaGiocatoreChat(pl)} accessibilityRole="button">
                    <Text style={styles.tabText}>🚩 Segnala</Text>
                  </Pressable>
                  <Pressable style={styles.tab} onPress={() => bloccaGiocatoreChat(pl)} accessibilityRole="button">
                    <Text style={styles.tabText}>{pl.chatBlocked ? '🔊 Sblocca' : '🔇 Blocca'}</Text>
                  </Pressable>
                </View>
              ))}
              {segnalazioni.slice(0, 10).map((x) => (
                <Text key={x.id} style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  🚩 {x.tipo} · {x.nome}: {x.testo} · {x.stato}
                </Text>
              ))}
              {segnalazioni.length === 0 && (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Nessuna segnalazione. Bravi! 💛</Text>
              )}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>💎 Pacchetti freemium</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Anteprima bloccata: nessun pagamento adesso.</Text>
              {PACCHETTI_FREEMIUM.map((pack) => (
                <Pressable key={pack.id} style={[styles.menuRiga, notteAttiva && styles.menuRigaNotte]}
                  accessibilityRole="button"
                  onPress={() => Alert.alert('🔒 ' + pack.nome, pack.prezzo + ' · Presto. Adesso nessun pagamento.')}>
                  <Text style={styles.menuEmoji}>{pack.emoji}</Text>
                  <View style={styles.flex}>
                    <Text style={[styles.menuNome, notteAttiva && styles.testoNotte]}>{pack.nome}</Text>
                    <Text style={[styles.menuDescrizione, notteAttiva && styles.piccoloNotte]}>{pack.sotto}</Text>
                  </View>
                  <Text style={[styles.menuNome, notteAttiva && styles.testoNotte]}>{pack.prezzo}</Text>
                </Pressable>
              ))}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📊 Dati locali</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Solo su questo telefono. Nessun dato personale inviato.
              </Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                Eventi {analytics.eventi} · 🎉 Sorprese {analytics.sorprese} · 🚩 Segnalazioni {analytics.segnalazioni} · 🐞 Bug {analytics.bug}
              </Text>
              {Object.entries(analytics.modalita).sort((a, b) => b[1] - a[1]).map(([id, n]) => (
                <Text key={id} style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {giocoCatalogo(id as Screen).emoji} {giocoCatalogo(id as Screen).nome}: {n} partite
                </Text>
              ))}
              <Bottone testo="🐞 Segnala un bug" colori={['#78909C', '#455A64']} piccolo
                onPress={() => { registraEvento('bug'); aggiungiSegnalazione('bug', selected?.name || 'Giocatore', 'Bug segnalato da Salvataggi e rete'); Alert.alert('🐞 Grazie', 'Bug salvato nei dati locali.'); }} />
            </View>
          </View>
        )}

        {screen === 'impostazioni' && (
          <View>
            <Text style={styles.impostazioniSottotitolo}>
              Tocca SÌ o NO. Altre scelte: tocca la riga.
            </Text>
            <Text style={styles.impostazioniNota}>Paga Pegno! · Versione {APP_VERSION}</Text>

            <GruppoImpostazioni titolo="Generale">
              <RigaImpostazione
                icona="🌙"
                nome="Modalità notte"
                descrizione={notteAttiva ? 'Ora è notte' : 'Ora è giorno'}
                valore={nightMode === 'auto' ? 'Automatica' : nightMode === 'notte' ? 'Notte' : 'Giorno'}
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'notte' ? null : 'notte')}
              />
              {impostazioneAperta === 'notte' && (
                <>
                  <OpzioneImpostazione nome="Automatica" descrizione="Notte dalle 20:00 alle 07:00"
                    selezionata={nightMode === 'auto'}
                    onPress={() => { setNightMode('auto'); setImpostazioneAperta(null); }} />
                  <OpzioneImpostazione nome="Sempre giorno"
                    selezionata={nightMode === 'giorno'}
                    onPress={() => { setNightMode('giorno'); setImpostazioneAperta(null); }} />
                  <OpzioneImpostazione nome="Sempre notte"
                    selezionata={nightMode === 'notte'}
                    onPress={() => { setNightMode('notte'); setImpostazioneAperta(null); }} />
                </>
              )}
              <RigaImpostazione icona="🔊" nome="Suoni e musichetta"
                descrizione={soundsOn ? 'Effetti e musica accesi' : 'Tutto in silenzio'}>
                <InterruttoreSiNo value={soundsOn} onChange={setSoundsOn} />
              </RigaImpostazione>
              <RigaImpostazione icona="🎵" nome="Prova la musichetta"
                onPress={() => suono('musica')} />
              <RigaImpostazione icona="🎓" nome="Tutorial" valore="30 secondi"
                onPress={apriTutorial} />
              <RigaImpostazione icona="⭐" nome="Giochi preferiti"
                valore={`${favoriteGames.length}`}
                descrizione="Si scelgono con la stella in Giochi"
                onPress={() => { setOnlyFavorites(true); setScreen('giochi'); }} />
            </GruppoImpostazioni>

            <GruppoImpostazioni titolo="Tema e lingua">
              <RigaImpostazione
                icona="🎨"
                nome="Pacchetto a tema"
                descrizione={temaAttivo.descrizione}
                valore={`${temaAttivo.emoji} ${temaAttivo.nome}`}
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'tema' ? null : 'tema')}
              />
              {impostazioneAperta === 'tema' && TEMI.map((t) => (
                <OpzioneImpostazione key={t.id}
                  nome={`${t.emoji} ${t.nome}`}
                  descrizione={t.descrizione}
                  selezionata={themeId === t.id}
                  onPress={() => { scegliTema(t.id); setImpostazioneAperta(null); }} />
              ))}
              <RigaImpostazione
                icona="🌍"
                nome="Lingua principale"
                valore={`${linguaDi(appLanguage).flag} ${linguaDi(appLanguage).nome}`}
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'lingua' ? null : 'lingua')}
              />
              {impostazioneAperta === 'lingua' && LINGUE.map((l) => (
                <OpzioneImpostazione key={l.code}
                  nome={`${l.flag} ${l.nome}`}
                  selezionata={appLanguage === l.code}
                  onPress={() => { setAppLanguage(l.code); setImpostazioneAperta(null); }} />
              ))}
            </GruppoImpostazioni>

            <GruppoImpostazioni titolo="Accessibilità e dati">
              <RigaImpostazione icona="◐" nome="Alto contrasto"
                descrizione="Nero, bianco e testi forti">
                <InterruttoreSiNo value={altoContrasto} onChange={setAltoContrasto} />
              </RigaImpostazione>
              <RigaImpostazione icona="🔊" nome="Lettore schermo"
                descrizione={lettoreSchermo ? 'Acceso: annuncio ogni schermata' : 'Spento sul telefono'}
                valore={lettoreSchermo ? 'SÌ' : 'NO'} />
              <RigaImpostazione icona="👆" nome="Blocco biometrico"
                descrizione="Impronta/viso o codice telefono, se disponibili">
                <InterruttoreSiNo value={bloccoBiometrico} onChange={cambiaBloccoBiometrico} />
              </RigaImpostazione>
              <Text style={styles.impostazioniNota}>
                {sicurezzaStato} Account vero: anteprima finché non c'è server. Backup con password: cifrato.
              </Text>
            </GruppoImpostazioni>

            <GruppoImpostazioni titolo="Sicurezza">
              <RigaImpostazione icona="🧸" nome="Bambini e famiglia"
                descrizione="Zero alcol, sempre">
                <InterruttoreSiNo value={kidsMode} onChange={cambiaModalitaBambini} />
              </RigaImpostazione>
              <RigaImpostazione icona="🍹" nome="Modalità con alcol"
                descrizione={kidsMode ? 'Bloccata dai bambini' : alcolProvaCreatore ? 'Prova creatore · conferma 18+' : '🔒 A pagamento 1,99 € · solo 18+ · anteprima'}>
                <InterruttoreSiNo
                  value={alcoholMode && !kidsMode}
                  disabled={kidsMode}
                  onChange={cambiaModalitaAlcol}
                />
              </RigaImpostazione>
              <RigaImpostazione icona="🛡️" nome="Filtro chat forte"
                descrizione={kidsMode
                  ? 'Con i bambini è massimo sempre'
                  : chatFilterLevel === 'forte' ? 'Blocca i messaggi cattivi' : 'No: copre con le stelle'}>
                <InterruttoreSiNo
                  value={kidsMode || chatFilterLevel === 'forte'}
                  disabled={kidsMode}
                  onChange={(v) => setChatFilterLevel(v ? 'forte' : 'normale')}
                />
              </RigaImpostazione>
              <Text style={styles.impostazioniNota}>
                🔒 Alcol 1,99 € solo 18+, anteprima senza pagamento. Max {MAX_SHOT} shot. Nessun premio in shot. Allergie e no-alcol sempre rispettati.
                Chat: avviso 1/3, 2/3, al 3/3 ban. Sblocco solo dall’host.
              </Text>
            </GruppoImpostazioni>

            <GruppoImpostazioni titolo="Dado parlante">
              <RigaImpostazione icona="🎲" nome="Dado parlante"
                descrizione={dadoParlanteAttivo ? 'Parla e reagisce con tutti' : 'Dado zitto'}>
                <InterruttoreSiNo
                  value={dadoParlanteAttivo}
                  onChange={(v) => {
                    setDadoParlanteAttivo(v);
                    if (v) {
                      setDadoMsg('Eccomi! Ora parlo io: se uno è lento gli dico: dai, sbrigati!');
                      setDadoFace('😄');
                      parla('Eccomi! Ora parlo io! Se uno ci mette troppo, gli dico: dai, sbrigati!');
                    } else {
                      spegniAscolto('Dado spento: anche l’ascolto è spento.');
                      setDadoUrgente(false);
                      setDadoMsg('Dado zitto… per ora. Riaccendimi quando vuoi ridere!');
                      setDadoFace('🤐');
                    }
                  }}
                />
              </RigaImpostazione>
              <RigaImpostazione
                icona="🗣️"
                nome="Voce del dado"
                valore={`${(VOCI_DADO.find((v) => v.id === voceDadoId) || VOCI_DADO[0]).emoji} ${(VOCI_DADO.find((v) => v.id === voceDadoId) || VOCI_DADO[0]).nome}`}
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'voce' ? null : 'voce')}
              />
              {impostazioneAperta === 'voce' && VOCI_DADO.map((v) => (
                <OpzioneImpostazione key={v.id}
                  nome={`${v.emoji} ${v.nome}`}
                  descrizione={v.descrizione}
                  selezionata={voceDadoId === v.id}
                  onPress={() => { scegliVoceDado(v); setImpostazioneAperta(null); }} />
              ))}
              <RigaImpostazione icona="🎙️" nome="Ascolto conversazione"
                descrizione="Solo col consenso di tutti, spia rossa visibile, nessuna registrazione">
                <InterruttoreSiNo
                  value={ascoltoAttivo || ascoltoVuoleRef.current}
                  onChange={(v) => { if (v) chiediConsensoAscolto(); else spegniAscolto(); }}
                />
              </RigaImpostazione>
              {!!ascoltoStato && <Text style={styles.impostazioniNota}>{ascoltoStato}</Text>}
              <RigaImpostazione icona="🤖" nome="IA vera del dado"
                descrizione={iaDadoAttiva
                  ? (iaSupabaseUrl.trim() && iaChiavePubblica.trim()
                    ? 'Battute nuove inventate dall’IA, gratis'
                    : 'Accesa, da collegare nell’area creatore')
                  : 'No: solo frasi comiche locali'}>
                <InterruttoreSiNo value={iaDadoAttiva} onChange={setIaDadoAttiva} />
              </RigaImpostazione>
              <RigaImpostazione icona="💬" nome="Commenti IA in partita"
                descrizione={commentiIaAttivi
                  ? 'Penitenze, sorprese, round e riepilogo'
                  : 'No: solo battute locali'}>
                <InterruttoreSiNo value={commentiIaAttivi} onChange={setCommentiIaAttivi} />
              </RigaImpostazione>
              <RigaImpostazione icona="⏱️" nome="Frequenza commenti"
                valore={frequenzaCommenti === 'rara' ? 'Rara' : frequenzaCommenti === 'spesso' ? 'Spesso' : 'Normale'}
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'commenti-ia' ? null : 'commenti-ia')} />
              {impostazioneAperta === 'commenti-ia' && ([
                ['rara', 'Rara · solo momenti importanti'],
                ['normale', 'Normale · con calma'],
                ['spesso', 'Spesso · quasi ogni evento'],
              ] as [FrequenzaCommenti, string][]).map(([id, nome]) => (
                <OpzioneImpostazione key={id} nome={nome} selezionata={frequenzaCommenti === id}
                  onPress={() => { setFrequenzaCommenti(id); setImpostazioneAperta(null); }} />
              ))}
              <RigaImpostazione icona="🔐" nome="Area creatore IA"
                valore={creatoreAperto ? 'Aperta' : 'Chiusa'}
                descrizione="Indirizzo e chiave pubblica, nascosti ai clienti"
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'ia-creatore' ? null : 'ia-creatore')} />
              {impostazioneAperta === 'ia-creatore' && !creatoreAperto && (
                <View style={styles.iaCreatoreBox}>
                  <Text style={styles.impostazioniNota}>
                    Solo per il creatore. Inserisci il codice per vedere i campi di collegamento.
                  </Text>
                  <TextInput
                    value={creatoreCodice}
                    onChangeText={setCreatoreCodice}
                    placeholder="Codice creatore"
                    secureTextEntry
                    keyboardType="number-pad"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.input}
                  />
                  <Pressable onPress={apriAreaCreatore} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>Apri area creatore</Text>
                  </Pressable>
                </View>
              )}
              {impostazioneAperta === 'ia-creatore' && creatoreAperto && (
                <View style={styles.iaCreatoreBox}>
                  <Text style={styles.impostazioniNota}>
                    Indirizzo progetto Supabase e chiave PUBBLICA. Mai la chiave segreta Gemini e mai sb_secret: quelle restano solo nei secret Supabase.
                  </Text>
                  <TextInput
                    value={iaSupabaseUrl}
                    onChangeText={(v) => setIaSupabaseUrl(v.trim())}
                    placeholder="https://xxxx.supabase.co"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    style={styles.input}
                  />
                  <TextInput
                    value={iaChiavePubblica}
                    onChangeText={(v) => { const pulita = v.trim(); setIaChiavePubblica(pulita.startsWith('sb_secret') ? '' : pulita); }}
                    placeholder="Chiave pubblica sb_publishable_…"
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    style={styles.input}
                  />
                  <Pressable onPress={provaIaDado} disabled={iaInCorso} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>
                      {iaInCorso ? 'Provo…' : 'Prova IA vera'}
                    </Text>
                  </Pressable>
                  <RigaImpostazione icona="🍹" nome="Prova sblocco alcol"
                    descrizione="Solo creatore: prova modalità alcol 18+">
                    <InterruttoreSiNo value={alcolProvaCreatore} onChange={(v) => { setAlcolProvaCreatore(v); if (!v) setAlcoholMode(false); }} />
                  </RigaImpostazione>
                  <RigaImpostazione icona="⚡" nome="Realtime WebSocket"
                    descrizione={realtimeStato}>
                    <InterruttoreSiNo value={realtimeAttivo} onChange={setRealtimeAttivo} />
                  </RigaImpostazione>
                  <RigaImpostazione icona="☁️" nome="Cloud salvataggi"
                    descrizione="Anteprima: serve tabella/regole server">
                    <InterruttoreSiNo value={cloudAttivo} onChange={setCloudAttivo} />
                  </RigaImpostazione>
                  <Text style={styles.impostazioniNota}>
                    🎛️ Controllo remoto · attiva v{configRemota.version} · bozza v{configBozza.version}. {configStato}
                    {'\n'}Sicurezze mai modificabili da remoto: max {MAX_SHOT} shot, Passa sempre, allergie/non beve, mai punti per bere.
                  </Text>
                  {([
                    ['Punti round', configBozza.points.roundBase, (v: number) => setConfigBozza((c) => ({ ...c, points: { ...c.points, roundBase: v } })), 1],
                    ['Punti obbligo', configBozza.points.obligation, (v: number) => setConfigBozza((c) => ({ ...c, points: { ...c.points, obligation: v } })), 1],
                    ['Punti riscatto', configBozza.points.redemption, (v: number) => setConfigBozza((c) => ({ ...c, points: { ...c.points, redemption: v } })), 1],
                    ['Bonus', configBozza.points.bonus, (v: number) => setConfigBozza((c) => ({ ...c, points: { ...c.points, bonus: v } })), 1],
                    ['Sfida giorno', configBozza.points.daily, (v: number) => setConfigBozza((c) => ({ ...c, points: { ...c.points, daily: v } })), 5],
                    ['Round partita', configBozza.rounds, (v: number) => setConfigBozza((c) => ({ ...c, rounds: v })), 1],
                    ['Timer penalità sec', configBozza.timers.penaltySec, (v: number) => setConfigBozza((c) => ({ ...c, timers: { ...c.timers, penaltySec: v } })), 10],
                    ['Timer riscatto sec', configBozza.timers.redemptionSec, (v: number) => setConfigBozza((c) => ({ ...c, timers: { ...c.timers, redemptionSec: v } })), 5],
                    ['Sorprese ogni sec', configBozza.timers.surpriseSec, (v: number) => setConfigBozza((c) => ({ ...c, timers: { ...c.timers, surpriseSec: v } })), 15],
                  ] as [string, number, (v: number) => void, number][]).map(([nome, valore, cambia, passo]) => (
                    <View key={nome} style={styles.rowBetween}>
                      <Text style={styles.impostazioniNota}>{nome}: {valore}</Text>
                      <View style={styles.row}>
                        <Pressable style={styles.tab} accessibilityRole="button" accessibilityLabel={`Meno ${nome}`}
                          onPress={() => cambia(valore - passo)}>
                          <Text style={styles.tabText}>➖</Text>
                        </Pressable>
                        <Pressable style={styles.tab} accessibilityRole="button" accessibilityLabel={`Più ${nome}`}
                          onPress={() => cambia(valore + passo)}>
                          <Text style={styles.tabText}>➕</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                  <View style={styles.rowBetween}>
                    <Text style={styles.impostazioniNota}>
                      Moltiplicatore striscia: +{String(configBozza.points.streakStep).replace('.', ',')} fino a x{String(configBozza.points.streakMax).replace('.', ',')}
                    </Text>
                    <View style={styles.row}>
                      <Pressable style={styles.tab} accessibilityRole="button"
                        onPress={() => setConfigBozza((c) => ({ ...c, points: { ...c.points,
                          streakStep: Math.max(0, Math.round((c.points.streakStep - 0.25) * 100) / 100) } }))}>
                        <Text style={styles.tabText}>➖</Text>
                      </Pressable>
                      <Pressable style={styles.tab} accessibilityRole="button"
                        onPress={() => setConfigBozza((c) => ({ ...c, points: { ...c.points,
                          streakStep: Math.min(1, Math.round((c.points.streakStep + 0.25) * 100) / 100) } }))}>
                        <Text style={styles.tabText}>➕</Text>
                      </Pressable>
                    </View>
                  </View>
                  <TextInput value={configBozza.announcement}
                    onChangeText={(v) => setConfigBozza((c) => ({ ...c, announcement: v.slice(0, 140) }))}
                    placeholder="Annuncio in Home (vuoto = niente)" maxLength={140} style={styles.input} />
                  <TextInput value={configBozza.rulesText}
                    onChangeText={(v) => setConfigBozza((c) => ({ ...c, rulesText: v.slice(0, 220) }))}
                    placeholder="Regola extra in pre-partita (vuoto = niente)" maxLength={220} style={styles.input} />
                  <Text style={styles.impostazioniNota}>Giochi accesi/spenti (Quiz sempre acceso):</Text>
                  <View style={styles.row}>
                    {CATALOGO_GIOCHI.map((g) => {
                      const spento = configBozza.gamesDisabled.includes(g.id);
                      return (
                        <Pressable key={g.id} style={[styles.tab, !spento && styles.tabActive]}
                          accessibilityRole="button"
                          accessibilityLabel={`${g.nome} ${spento ? 'spento' : 'acceso'}`}
                          onPress={() => {
                            if (g.id === 'quiz') { Alert.alert('❓ Quiz sempre acceso', 'Serve almeno un gioco per tutti.'); return; }
                            setConfigBozza((c) => ({ ...c, gamesDisabled: spento
                              ? c.gamesDisabled.filter((x) => x !== g.id)
                              : [...c.gamesDisabled, g.id] }));
                          }}>
                          <Text style={styles.tabText}>{spento ? '⏸' : '✅'} {g.emoji} {g.nome}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Pressable onPress={() => scaricaConfigRemota(true)} disabled={configInCorso} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>{configInCorso ? 'Scarico…' : '⬇️ Scarica config dal server'}</Text>
                  </Pressable>
                  <Pressable onPress={applicaBozzaLocale} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>🧪 Prova bozza solo qui</Text>
                  </Pressable>
                  <Pressable onPress={preparaSqlConfig} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>📋 Prepara SQL per Supabase</Text>
                  </Pressable>
                  {!!configSql && (
                    <TextInput value={configSql} multiline selectTextOnFocus style={styles.input} />
                  )}
                  <Pressable onPress={pubblicaConfigServer} disabled={configInCorso} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>☁️ Prova pubblica sul server</Text>
                  </Pressable>
                  <Pressable onPress={() => { setConfigBozza(CONFIG_DEFAULT); setConfigSql(''); }} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>♻️ Bozza ai valori base</Text>
                  </Pressable>
                  <Text style={styles.impostazioniNota}>
                    📊 Telemetria anonima · eventi {analytics.eventi} · sorprese {analytics.sorprese} · segnalazioni {analytics.segnalazioni} · bug {analytics.bug} · errori locali {erroriLocali.length} · coda {codaTelemetria.length}
                    {'\n'}Modalità giocate: {Object.entries(analytics.modalita).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(' · ') || 'ancora niente'}
                    {'\n'}{telemetriaStato}
                  </Text>
                  {erroriLocali.slice(0, 5).map((e) => (
                    <Text key={e.id} style={styles.impostazioniNota}>🐞 {e.messaggio}</Text>
                  ))}
                  <TextInput value={telemetriaEndpoint}
                    onChangeText={(v) => setTelemetriaEndpoint(v.trim().slice(0, 300))}
                    placeholder="Endpoint telemetria https://… (vuoto = anteprima)"
                    autoCapitalize="none" autoCorrect={false} keyboardType="url" style={styles.input} />
                  <Pressable onPress={inviaTelemetria} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>📤 Invia telemetria anonima</Text>
                  </Pressable>
                  <Pressable onPress={() => { setErroriLocali([]); setCodaTelemetria([]); }} style={styles.impostazioniBottoneNero}>
                    <Text style={styles.impostazioniBottoneNeroText}>🧹 Pulisci errori e coda</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setCreatoreAperto(false)}
                    style={styles.impostazioniBottoneNero}
                  >
                    <Text style={styles.impostazioniBottoneNeroText}>Chiudi area creatore</Text>
                  </Pressable>
                </View>
              )}
              {!!iaStato && <Text style={styles.impostazioniNota}>{iaStato}</Text>}
              <RigaImpostazione icona="🥺" nome="Dado geloso"
                descrizione="Vi chiama se non giocate">
                <InterruttoreSiNo value={dadoGelosoAttivo} onChange={setDadoGelosoAttivo} />
              </RigaImpostazione>
              <RigaImpostazione
                icona="✏️"
                nome="Nome della mascotte"
                valore={`${mascotte.emoji} ${mascotte.nome}`}
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'mascotte' ? null : 'mascotte')}
              />
              {impostazioneAperta === 'mascotte' && MASCOTTE.map((m) => (
                <OpzioneImpostazione key={m.id}
                  nome={`${m.emoji} ${m.nome}`}
                  selezionata={mascotId === m.id}
                  onPress={() => { scegliMascotte(m); setImpostazioneAperta(null); }} />
              ))}
              <RigaImpostazione icona="🎲" nome="Schermata del dado"
                onPress={() => setScreen('mascotte')} />
            </GruppoImpostazioni>

            <GruppoImpostazioni titolo="Sorprese e rete">
              <RigaImpostazione icona="🎉" nome="Sorprese dal vivo"
                descrizione={filtroAttivo === 'family' ? 'Family: dolci, brindisi acqua' : 'Serata: gruppo, brindisi acqua'}>
                <InterruttoreSiNo value={sorpreseAttive} onChange={setSorpreseAttive} />
              </RigaImpostazione>
              <RigaImpostazione icona="⏱️" nome="Frequenza sorprese"
                valore={frequenzaSorprese === 'rara' ? 'Ogni 3 min' : frequenzaSorprese === 'spesso' ? 'Ogni 45 sec' : 'Ogni 90 sec'}
                onPress={() => setImpostazioneAperta(impostazioneAperta === 'sorprese' ? null : 'sorprese')} />
              {impostazioneAperta === 'sorprese' && ([
                ['rara', 'Rara · ogni 3 minuti'], ['normale', 'Normale · ogni 90 secondi'],
                ['spesso', 'Spesso · ogni 45 secondi'],
              ] as [FrequenzaSorprese, string][]).map(([id, nome]) => (
                <OpzioneImpostazione key={id} nome={nome} selezionata={frequenzaSorprese === id}
                  onPress={() => { setFrequenzaSorprese(id); setImpostazioneAperta(null); }} />
              ))}
              <RigaImpostazione icona="✈️" nome="Offline / Aereo"
                descrizione={`Coda locale: ${codaSync.length} azioni`}>
                <InterruttoreSiNo value={offlineMode} onChange={(v) => {
                  setOfflineMode(v);
                  setSyncStato(v ? '✈️ Offline: azioni in coda sul telefono.' : '📶 Online: puoi sincronizzare la coda.');
                }} />
              </RigaImpostazione>
              <RigaImpostazione icona="📊" nome="Dati anonimi di gioco"
                descrizione={telemetriaConsenso
                  ? 'SÌ: eventi anonimi, nessun nome. Invio solo se il creatore ha messo un endpoint'
                  : 'NO: niente eventi raccolti né inviati'}>
                <InterruttoreSiNo value={telemetriaConsenso} onChange={(v) => {
                  setTelemetriaConsenso(v);
                  telemetriaConsensoRef.current = v;
                  if (!v) { setCodaTelemetria([]); setTelemetriaStato('Spenta: coda anonima cancellata, nessun invio.'); }
                  else setTelemetriaStato('Consenso acceso: eventi anonimi in coda locale, invio solo a endpoint creatore.');
                }} />
              </RigaImpostazione>
              <RigaImpostazione icona="🎛️" nome="Regole aggiornate"
                descrizione={`Config v${configRemota.version} · ${configStato}`}
                onPress={() => scaricaConfigRemota(true)} />
              <RigaImpostazione icona="☁️" nome="Salvataggi e rete"
                descrizione="Cloud, backup, segnalazioni, dati locali"
                onPress={() => setScreen('sistema')} />
            </GruppoImpostazioni>

          </View>
        )}

        {screen === 'giochi' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>Scegli il gioco 🎮</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Chi perde paga pegno! 🎡</Text>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🔎 Cerca o preferiti ⭐</Text>
              <TextInput
                style={[styles.input, notteAttiva && styles.inputNotte]}
                value={gameSearch}
                onChangeText={setGameSearch}
                placeholder="Cerca un gioco, es. quiz, ruota, coppia…"
                placeholderTextColor={notteAttiva ? '#B0BEC5' : '#78909C'}
              />
              <View style={styles.row}>
                <Pressable style={[styles.tab, !onlyFavorites && styles.tabActive]}
                  onPress={() => setOnlyFavorites(false)}>
                  <Text style={styles.tabText}>🎮 Tutti ({GIOCHI.length})</Text>
                </Pressable>
                <Pressable style={[styles.tab, onlyFavorites && styles.tabActive]}
                  onPress={() => setOnlyFavorites(true)}>
                  <Text style={styles.tabText}>⭐ Preferiti ({favoriteGames.length})</Text>
                </Pressable>
                {!!gameSearch && (
                  <Pressable style={styles.tab} onPress={() => setGameSearch('')}>
                    <Text style={styles.tabText}>✖ Pulisci ricerca</Text>
                  </Pressable>
                )}
              </View>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                ⭐ sopra un gioco = preferito, salvato sul telefono.
              </Text>
            </View>
            {spazioPubblicita}
            {giochiFiltrati.length === 0 ? (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {onlyFavorites && !favoriteGames.length
                    ? '⭐ Nessun preferito: tocca la stella su un gioco.'
                    : `🔎 Nessun gioco trovato per “${gameSearch}”. Prova un altro nome.`}
                </Text>
                <Bottone testo="🎮 Mostra tutti i giochi" colori={['#43A047', '#1B5E20']} piccolo
                  onPress={() => { setGameSearch(''); setOnlyFavorites(false); }} />
              </View>
            ) : (
              <View style={styles.grid}>
                {giochiFiltrati.map((g) => (
                  <View key={g.id} style={styles.gridItem}>
                    <Pressable style={styles.favRow} onPress={() => togglePreferito(g.id)}>
                      <Text style={styles.favStar}>{favoriteGames.includes(g.id) ? '⭐' : '☆'}</Text>
                      <Text style={[styles.favText, notteAttiva && styles.testoNotte]}>
                        {favoriteGames.includes(g.id) ? 'Preferito' : 'Salva preferito'}
                      </Text>
                    </Pressable>
                    <Bottone
                      testo={`${g.emoji}\n${g.nome}`}
                      colori={g.colori}
                      onPress={() => apriPrePartita(g.id)}
                    />
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {screen === 'dadi' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎲 Dadi per scegliere</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Quanti dadi? {diceCount}</Text>
            <View style={styles.row}>
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <Pressable key={n} style={[styles.tab, diceCount === n && styles.tabActive]} onPress={() => setDiceCount(n)}>
                  <Text style={styles.tabText}>{n}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              {stileDado.emoji} Dadi: {stileDado.nome}
              {stiliSbloccati ? ' (sbloccati da campione/Premium)' : ' (personalizzati da campione/Premium)'}
            </Text>
            <Animated.View style={[styles.diceRow, { transform: [{ translateY: diceBounce }] }]}>
              {dice.map((d, i) => (
                <View key={i} accessible accessibilityLabel={`Dado ${d}`} accessibilityRole="image">
                  <DadoVettoriale valore={d} stile={stileDado} size={92} livello={livelloDadoInUso} animato={diceRolling} ritardo={i * 90} />
                </View>
              ))}
            </Animated.View>
            <Bottone testo="🎨 Personalizza dadi e sfondi"
              colori={['#6A1B9A', '#311B92']} piccolo onPress={() => setScreen('personalizza')} />
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Totale: {dice.reduce((a, b) => a + b, 0)}{diceRolling ? ' …rotolano!' : ''}</Text>
            <Bottone testo="🎲 Lancia i dadi" colori={['#FB8C00', '#E65100']} onPress={lanciaDadi} />
            <Bottone testo="🎡 Obbligo per chi è stato scelto" colori={['#8E24AA', '#4A148C']} onPress={() => giraRuota()} />
            {bloccoObbligo}
            {diceHistory.length > 0 && (
              <View>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Ultimi lanci (niente imbrogli!):</Text>
                {diceHistory.map((h, i) => <Text key={i} style={[styles.small, notteAttiva && styles.piccoloNotte]}>🎲 {h}</Text>)}
              </View>
            )}
          </View>
        )}

        {screen === 'ruota' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎡 Ruota degli obblighi</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Obbligo per: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((p) => (
                <Pressable key={p.id} style={[styles.tab, selectedId === p.id && styles.tabActive]} onPress={() => setSelectedId(p.id)}>
                  <Text style={styles.tabText}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.wheelPointer}>▼</Text>
            <Animated.View style={[styles.wheel, { transform: [{ rotate: wheelSpin }] }]}>
              {WHEEL_COLORS.map((c, i) => {
                const ang = (i * 45 * Math.PI) / 180;
                return (
                  <View
                    key={i}
                    style={[
                      styles.wheelDot,
                      { backgroundColor: c, left: 118 + Math.cos(ang) * 92, top: 118 + Math.sin(ang) * 92 },
                    ]}
                  />
                );
              })}
              <Text style={styles.wheelCenter}>🎡</Text>
            </Animated.View>
            <Bottone
              testo={wheelSpinning ? '🎡 Gira, gira, gira…' : '🎡 Gira la ruota!'}
              colori={['#8E24AA', '#4A148C']}
              onPress={() => giraRuota()}
            />
            {bloccoObbligo}
          </View>
        )}

        {screen === 'quiz' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>❓ Quiz</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Domanda per: {players[quizTurn % players.length]?.name || ''}
            </Text>
            <Text style={styles.quizQ}>{quizAttivo[quizIdx % quizAttivo.length].q}</Text>
            {quizAttivo[quizIdx % quizAttivo.length].options.map((opt, i) => (
              <Bottone
                key={i}
                testo={opt}
                colori={[['#1E88E5', '#0D47A1'], ['#43A047', '#1B5E20'], ['#FB8C00', '#E65100']][i] as [string, string]}
                onPress={() => rispondiQuiz(i)}
              />
            ))}
            {!!quizFeedback && <Text style={styles.obbligo}>{quizFeedback}</Text>}
            {quizFeedback.startsWith('❌') && (
              <Bottone testo="🎡 Obbligo per chi ha sbagliato" colori={['#8E24AA', '#4A148C']} onPress={() => giraRuota()} />
            )}
            {bloccoObbligo}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Punti quiz: {players.map((p) => `${p.name} ${quizScore[p.id] || 0}`).join(' · ')}
            </Text>
          </View>
        )}

        {screen === 'verita' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🤫 Verità o Obbligo</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Tocca a: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((p) => (
                <Pressable key={p.id} style={[styles.tab, selectedId === p.id && styles.tabActive]} onPress={() => setSelectedId(p.id)}>
                  <Text style={styles.tabText}>{p.name}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo="🤫 Verità" colori={['#039BE5', '#01579B']} onPress={verita} />
            <Bottone testo="🎡 Obbligo" colori={['#D81B60', '#880E4F']} onPress={() => { setVeritaTesto(''); giraRuota(); }} />
            {!!veritaTesto && <Text style={styles.obbligo}>{veritaTesto}</Text>}
            {bloccoObbligo}
          </View>
        )}

        {screen === 'reazione' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>⚡ Reazione veloce</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              {players[0]?.name || 'Giocatore 1'} contro {players[1]?.name || 'Giocatore 2'}: chi tocca prima quando diventa verde?
            </Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Tocca a: {players[reactionTurn]?.name || ''}</Text>
            <Pressable
              style={[
                styles.reactionBox,
                reactionState === 'wait' && styles.reactionWait,
                reactionState === 'go' && styles.reactionGo,
                reactionState === 'early' && styles.reactionEarly,
              ]}
              onPress={toccaReazione}
            >
              <Text style={styles.reactionText}>
                {reactionState === 'idle' ? 'Premi AVVIA' : reactionState === 'wait' ? 'Aspetta il verde…' : reactionState === 'go' ? 'TOCCA ORA!' : 'Troppo presto! 😂'}
              </Text>
            </Pressable>
            {reactionState === 'idle' && (
              <Bottone testo="⚡ Avvia" colori={['#5E35B1', '#311B92']} onPress={avviaReazione} />
            )}
            {reactionState === 'early' && (
              <Bottone testo="Riprova" colori={['#5E35B1', '#311B92']} onPress={avviaReazione} />
            )}
            {bloccoObbligo}
          </View>
        )}

        {screen === 'torneo' && (
          <View>
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏅 Torneo settimanale Lega</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              📅 Questa settimana: {formattaGiorno(settimanaStart)} → {formattaGiorno(settimanaEnd)}
            </Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              ⏳ Finisce tra {contoAllaRovescia(settimanaEnd - premiumNow)}.
              Campione: 👑 corona + {PUNTI.torneoSettimanale} punti Lega extra
              (più {PUNTI.torneo} del torneo) e 🏆 trofeo grande: 1 mese Premium
              gratis (niente pubblicità), più dadi personalizzati e sfondi molto
              belli sbloccati. Mai punti per bere, mai premio in shot.
            </Text>
            {campioneSettimana ? (
              <View style={styles.trofeoGrande}>
                <Text style={styles.trofeoGrandeEmoji}>👑🏆</Text>
                <Text style={styles.trofeoGrandeTitolo}>Campione di questa settimana</Text>
                <Text style={styles.trofeoGrandeNome}>{campioneSettimana.championName}</Text>
                <Text style={styles.trofeoGrandeSub}>
                  {linguaDi(campioneSettimana.language).flag}{' '}
                  {linguaDi(campioneSettimana.language).nome} · +
                  {campioneSettimana.pointsAwarded} punti Lega extra · prossimo torneo lunedì
                </Text>
                {!!campioneSettimana.premiumDaysAwarded && (
                  <Text style={styles.trofeoGrandeAcqua}>
                    🏆 Trofeo grande vinto: {campioneSettimana.premiumDaysAwarded} giorni
                    Premium gratis
                    {premioCampioneAttivo && premiumRewardUntil
                      ? `, attivo fino al ${formattaData(premiumRewardUntil)} (${giorniPremioRimasti === 1 ? 'resta 1 giorno' : `restano ${giorniPremioRimasti} giorni`})`
                      : ''} · 🎲 dadi personalizzati e 🌈 sfondi belli sbloccati!
                  </Text>
                )}
                <Bottone testo="🎨 Scegli dadi personalizzati e sfondo"
                  colori={['#6A1B9A', '#311B92']} piccolo onPress={() => setScreen('premium')} />
                <Bottone testo="↩️ Annulla campione (solo se hai sbagliato)"
                  colori={['#78909C', '#455A64']} piccolo onPress={annullaCampioneSettimana} />
              </View>
            ) : (
              <View>
                <Text style={styles.chatLabel}>✍️ Iscrizione: tocca i giocatori presenti</Text>
                <View style={styles.row}>
                  {players.map((pl) => (
                    <Pressable key={pl.id}
                      style={[styles.langChip, weeklyEntrants.includes(pl.id) && styles.langChipActive]}
                      onPress={() => toggleIscrittoSettimanale(pl.id)}>
                      <Text style={styles.langChipText}>
                        {weeklyEntrants.includes(pl.id) ? '✅' : '⬜'} {pl.avatarEmoji} {pl.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Iscritti: {iscrittiSettimanale.length}
                  {iscrittiSettimanale.length > 0
                    ? ` (${iscrittiSettimanale.map((pl) => pl.name).join(', ')})` : ''}
                  . Servono almeno 2.
                </Text>
                <Text style={styles.chatLabel}>🌍 Lingua del torneo</Text>
                <View style={styles.row}>
                  {LINGUE.map((l) => (
                    <Pressable key={l.code}
                      style={[styles.langChip, weeklyLanguage === l.code && styles.langChipActive]}
                      onPress={() => setWeeklyLanguage(l.code)}>
                      <Text style={styles.langChipText}>{l.flag} {l.nome}</Text>
                    </Pressable>
                  ))}
                </View>
                <Bottone
                  testo={`🏅 Avvia Torneo settimanale Lega (${linguaTorneo.flag} ${linguaTorneo.nome})`}
                  colori={['#FF8F00', '#E65100']}
                  onPress={() => avviaTorneo(true)} />
              </View>
            )}
            {campioniPassati.length > 0 && (
              <View>
                <Text style={styles.chatLabel}>👑 Storico campioni settimanali</Text>
                {campioniPassati.map((c) => (
                  <Text key={c.weekKey} style={[styles.text, notteAttiva && styles.testoNotte]}>
                    🏆 {formattaGiorno(c.weekStart)}: {c.championName} ·{' '}
                    {linguaDi(c.language).flag} {linguaDi(c.language).nome} · +
                    {c.pointsAwarded} punti Lega
                  </Text>
                ))}
              </View>
            )}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Su questo telefono il torneo è tra i presenti iscritti. Online, con account
              e server gratuito, il Torneo settimanale Lega sarà tra persone che parlano
              la stessa lingua.
            </Text>
          </View>
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏆 Torneo a eliminazione</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Per i giochi da meno di sei persone: sfide a coppie, chi vince va avanti, chi perde paga il pegno.
              {torneoSettimanaleAttivo ? ' 🏅 Questo tabellone è il Torneo settimanale Lega!' : ''}
            </Text>
            {!!torneoChampion && <Text style={styles.obbligo}>👑 Campione: {torneoChampion}!</Text>}
            {torneoRound.map((match, i) => (
              <View key={i} style={[styles.player, notteAttiva && styles.playerNotte]}>
                <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>Sfida {i + 1}: chi ha vinto?</Text>
                <View style={styles.row}>
                  {match.map((p) => (
                    <Bottone key={p.id} testo={`🏅 ${p.name}`} colori={['#00897B', '#004D40']} piccolo onPress={() => torneoVince(i, p)} />
                  ))}
                </View>
              </View>
            ))}
            {bloccoObbligo}
            <Bottone testo="🏆 Nuovo torneo" colori={['#FB8C00', '#E65100']} onPress={() => avviaTorneo(false)} />
          </View>
          </View>
        )}

        {screen === 'squadre' && (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>👥 Coppie e squadre</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                2 contro 2 oppure squadre più grandi: chi perde paga pegno insieme!
                Vittoria squadra: +{PUNTI.squadra} punti squadra. Mai punti per bere.
              </Text>
              <Bottone testo="👥 Crea coppie 2 contro 2" colori={['#00897B', '#004D40']}
                onPress={() => creaSquadre('2v2')} />
              <Bottone testo="🎉 Due squadre con tutti i giocatori" colori={['#1E88E5', '#0D47A1']}
                onPress={() => creaSquadre('tutte')} piccolo />
              {teams.length > 0 && teams.length < 4 && (
                <Bottone testo="➕ Aggiungi squadra" colori={['#FB8C00', '#E65100']}
                  onPress={aggiungiSquadra} piccolo />
              )}
              {teams.length === 0 && (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Servono almeno 4 giocatori: aggiungili in Serata o nella Festa grande.</Text>
              )}
            </View>
            {teams.map((team) => (
              <View key={team.id} style={[styles.card, { borderColor: team.color }]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>{team.emoji} {team.name}</Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  ⭐ {team.points} punti squadra · 🏅 {team.wins} vittorie ·{' '}
                  {team.playerIds.length} giocatori
                </Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {players.filter((pl) => team.playerIds.includes(pl.id))
                    .map((pl) => pl.name).join(' + ') || 'Nessun giocatore ancora'}
                </Text>
                <Text style={styles.chatLabel}>Tocca un nome per metterlo in questa squadra:</Text>
                <View style={styles.row}>
                  {players.map((pl) => (
                    <Pressable key={pl.id}
                      style={[styles.tab, team.playerIds.includes(pl.id) && styles.tabActive]}
                      onPress={() => assegnaASquadra(pl.id, team.id)}>
                      <Text style={styles.tabText}>
                        {team.playerIds.includes(pl.id) ? '✅ ' : ''}{pl.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Bottone testo={`🏆 ${team.name} vince (+${PUNTI.squadra})`}
                  colori={['#43A047', '#1B5E20']} onPress={() => vittoriaSquadra(team)} piccolo />
                <Bottone testo="😜 Paga pegno insieme" colori={['#8E24AA', '#4A148C']}
                  onPress={() => pagaPegnoSquadra(team)} piccolo />
              </View>
            ))}
            {!!obbligo && <View style={[styles.card, notteAttiva && styles.cardNotte]}>{bloccoObbligo}</View>}
          </View>
        )}

        {screen === 'mazzi' && (() => {
          const mazzo = mazzoCorrente();
          const carteMazzo = mazzo ? cartePersonalizzate.filter((c) => c.mazzoId === mazzo.id) : [];
          return (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🃏 Mazzi personalizzabili</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Schede per categoria. Mazzi attivi entrano nei giochi. Nascosti o spenti: mai in gioco. Tutto salvato sul telefono, filtro sempre attivo.
              </Text>
              <View style={styles.row}>
                {CATEGORIE_MAZZI.map((cat) => (
                  <Pressable key={cat.id}
                    style={[styles.tab, mazzoTab === cat.id && styles.tabActive]}
                    accessibilityRole="button"
                    onPress={() => scegliSchedaMazzi(cat.id)}>
                    <Text style={styles.tabText}>{cat.emoji} {cat.nome}</Text>
                  </Pressable>
                ))}
              </View>
              <Bottone testo="➕ Aggiungi carta al volo" colori={['#E53935', '#B71C1C']}
                onPress={() => aggiungiCartaAlVolo(mazzoTab)} />
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>
                {CATEGORIE_MAZZI.find((c) => c.id === mazzoTab)?.emoji} Mazzi {CATEGORIE_MAZZI.find((c) => c.id === mazzoTab)?.nome}
              </Text>
              {mazziCategoria().map((m) => (
                <View key={m.id} style={[styles.player, notteAttiva && styles.playerNotte,
                  mazzo?.id === m.id && styles.playerSelected]}>
                  <Pressable accessibilityRole="button" onPress={() => setMazzoSelezionatoId(m.id)}>
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                      {m.emoji} {m.nome} · {cartePersonalizzate.filter((c) => c.mazzoId === m.id).length} carte
                      {m.nascosto ? ' · 🙈 nascosto' : m.attivo ? ' · ✅ in gioco' : ' · ⏸ spento'}
                    </Text>
                  </Pressable>
                  <View style={styles.row}>
                    <Pressable style={styles.quickChip} accessibilityRole="button"
                      onPress={() => setMazziPersonalizzati((prev) => prev.map((x) => (
                        x.id === m.id ? { ...x, attivo: !x.attivo } : x)))}>
                      <Text style={styles.quickChipText}>{m.attivo ? '⏸ Spegni' : '▶️ Accendi'}</Text>
                    </Pressable>
                    <Pressable style={styles.quickChip} accessibilityRole="button"
                      onPress={() => setMazziPersonalizzati((prev) => prev.map((x) => (
                        x.id === m.id ? { ...x, nascosto: !x.nascosto } : x)))}>
                      <Text style={styles.quickChipText}>{m.nascosto ? '👀 Mostra' : '🙈 Nascondi'}</Text>
                    </Pressable>
                    <Pressable style={styles.quickChip} accessibilityRole="button" onPress={() => modificaMazzo(m)}>
                      <Text style={styles.quickChipText}>✏️ Modifica</Text>
                    </Pressable>
                    <Pressable style={styles.quickChip} accessibilityRole="button" onPress={() => eliminaMazzo(m)}>
                      <Text style={styles.quickChipText}>🗑 Elimina</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
              {mazziCategoria().length === 0 && (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Nessun mazzo qui: creane uno sotto.</Text>
              )}
              <TextInput
                style={[styles.input, notteAttiva && styles.inputNotte]}
                placeholder="Nome nuovo mazzo"
                value={nuovoMazzoNome}
                maxLength={40}
                onChangeText={setNuovoMazzoNome}
              />
              <Bottone testo={mazzoInModificaId ? '💾 Salva nome mazzo' : '➕ Crea mazzo'}
                colori={['#00897B', '#004D40']} piccolo onPress={salvaMazzo} />
              {!!mazzoInModificaId && (
                <Bottone testo="Annulla modifica mazzo" colori={['#78909C', '#455A64']} piccolo
                  onPress={() => { setMazzoInModificaId(''); setNuovoMazzoNome(''); }} />
              )}
            </View>

            {mostraFormCarta && (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>
                  {cartaInModificaId ? '✏️ Modifica carta' : '➕ Nuova carta'} · {mazzo?.emoji} {mazzo?.nome || ''}
                </Text>
                <View style={styles.row}>
                  {([['obbligo', '😜 Obbligo'], ['verita', '🤫 Verità'], ['quiz', '❓ Quiz']] as [TipoCarta, string][]).map(([tipo, nome]) => (
                    <Pressable key={tipo}
                      style={[styles.tab, cartaTipo === tipo && styles.tabActive]}
                      accessibilityRole="button" onPress={() => setCartaTipo(tipo)}>
                      <Text style={styles.tabText}>{nome}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  style={[styles.input, notteAttiva && styles.inputNotte]}
                  placeholder={cartaTipo === 'quiz' ? 'Domanda quiz' : cartaTipo === 'verita' ? 'Domanda verità' : 'Obbligo divertente e pulito'}
                  value={cartaTesto}
                  maxLength={160}
                  multiline
                  onChangeText={setCartaTesto}
                />
                {cartaTipo === 'quiz' && cartaOpzioni.map((opzione, i) => (
                  <View key={i}>
                    <TextInput
                      style={[styles.input, notteAttiva && styles.inputNotte]}
                      placeholder={`Risposta ${i + 1}`}
                      value={opzione}
                      maxLength={60}
                      onChangeText={(v) => setCartaOpzioni((prev) => prev.map((o, j) => (j === i ? v : o)))}
                    />
                    <Pressable style={[styles.tab, cartaRisposta === i && styles.tabActive]}
                      accessibilityRole="button" onPress={() => setCartaRisposta(i)}>
                      <Text style={styles.tabText}>{cartaRisposta === i ? '✅ Risposta giusta' : 'Segna come giusta'}</Text>
                    </Pressable>
                  </View>
                ))}
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  🚫 Filtro attivo: niente parole cattive, pericoli o bere/alcol. Passa sempre possibile in partita.
                </Text>
                <Bottone testo={cartaInModificaId ? '💾 Salva carta' : '➕ Aggiungi carta'}
                  colori={['#D81B60', '#880E4F']} onPress={salvaCarta} />
                <Bottone testo="Annulla" colori={['#78909C', '#455A64']} piccolo
                  onPress={() => { setMostraFormCarta(false); setCartaInModificaId(''); }} />
              </View>
            )}

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>
                🃏 Carte · {mazzo?.nome || 'nessun mazzo'} ({carteMazzo.length})
              </Text>
              {carteMazzo.map((c) => (
                <View key={c.id} style={[styles.player, notteAttiva && styles.playerNotte]}>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    {c.tipo === 'quiz' ? '❓' : c.tipo === 'verita' ? '🤫' : '😜'} {c.text}
                    {c.nascosta ? ' · 🙈 nascosta' : ''}
                  </Text>
                  {c.tipo === 'quiz' && (
                    <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                      {c.options.map((o, i) => `${i === c.answer ? '✅' : '·'} ${o}`).join('  ')}
                    </Text>
                  )}
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>di {c.authorName}</Text>
                  <View style={styles.row}>
                    <Pressable style={styles.quickChip} accessibilityRole="button" onPress={() => modificaCarta(c)}>
                      <Text style={styles.quickChipText}>✏️ Modifica</Text>
                    </Pressable>
                    <Pressable style={styles.quickChip} accessibilityRole="button"
                      onPress={() => setCartePersonalizzate((prev) => prev.map((x) => (
                        x.id === c.id ? { ...x, nascosta: !x.nascosta } : x)))}>
                      <Text style={styles.quickChipText}>{c.nascosta ? '👀 Mostra' : '🙈 Nascondi'}</Text>
                    </Pressable>
                    <Pressable style={styles.quickChip} accessibilityRole="button" onPress={() => segnalaCarta(c)}>
                      <Text style={styles.quickChipText}>🚩 Segnala</Text>
                    </Pressable>
                    <Pressable style={styles.quickChip} accessibilityRole="button" onPress={() => eliminaCarta(c)}>
                      <Text style={styles.quickChipText}>🗑 Elimina</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
              {carteMazzo.length === 0 && (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Nessuna carta in questo mazzo. Tocca “Aggiungi carta al volo”.
                </Text>
              )}
            </View>
          </View>
          );
        })()}

        {screen === 'miei-obblighi' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>✍️ Obblighi creati da voi</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Ognuno scrive i suoi obblighi: l’app li mescola con quelli normali
              nella ruota. Salvati su questo telefono. Parole cattive e obblighi
              di bere non sono ammessi: mai premi per bere.
            </Text>
            <Text style={styles.chatLabel}>Chi scrive? {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={[styles.input, notteAttiva && styles.inputNotte]}
              placeholder="Es. Fai la telecronaca del prossimo turno"
              value={customObbligoText}
              maxLength={120}
              onChangeText={setCustomObbligoText}
            />
            <Bottone testo="➕ Aggiungi il mio obbligo" colori={['#D81B60', '#880E4F']}
              onPress={aggiungiObbligoPersonalizzato} />
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Ora in ruota: {obblighiAttivi.length} obblighi
              ({customObblighi.length} vostri + {obblighiAttivi.length - customObblighi.length} dell’app/tema).
            </Text>
            {customObblighi.map((o) => (
              <View key={o.id} style={[styles.player, notteAttiva && styles.playerNotte]}>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🎡 {o.text}</Text>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>di {o.authorName}</Text>
                <Pressable onPress={() => segnalaObbligo(o)} accessibilityRole="button">
                  <Text style={styles.remove}>🚩 Segnala obbligo</Text>
                </Pressable>
                <Pressable onPress={() => setCustomObblighi((prev) => prev.filter((x) => x.id !== o.id))}>
                  <Text style={styles.remove}>Togli questo obbligo</Text>
                </Pressable>
              </View>
            ))}
            {customObblighi.length === 0 && (
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Nessun obbligo vostro ancora: scrivi il primo, farà ridere di più!</Text>
            )}
            <Bottone testo="🎡 Gira la ruota con tutti gli obblighi" colori={['#8E24AA', '#4A148C']}
              onPress={() => giraRuota()} piccolo />
            {bloccoObbligo}
          </View>
        )}

        {screen === 'sfida-giornaliera' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🌅 Sfida del Giorno</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Evento rotante: cambia ogni giorno, uguale per tutti su questo telefono.
              Fatta una volta al giorno: +{configRemota.points.daily} punti Lega e serie di giorni.
              Mai punti per bere. Passa sempre possibile.
            </Text>
            <Text style={styles.obbligo}>{eventoOggi.emoji} {eventoOggi.nome}\n{eventoOggi.missione}</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Missione extra: {missioneOggi}</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              🔜 Domani: {eventoDomani.emoji} {eventoDomani.nome} · {eventoDomani.missione}
            </Text>
            <Bottone testo={`${eventoOggi.emoji} Gioca evento di oggi`} colori={['#FB8C00', '#E65100']} piccolo
              onPress={() => apriPrePartita(eventoOggi.giocoId)} />
            <Text style={styles.chatLabel}>Chi la completa? {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>
                    {dailyDone[pl.id]?.lastDay === oggiKey ? '✅ ' : ''}{pl.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!!selected && (
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                {selected.name}: serie 🌅 {dailyDone[selected.id]?.streak || 0} giorni ·
                totale {dailyDone[selected.id]?.total || 0} sfide fatte ·
                record serie {dailyDone[selected.id]?.bestStreak || dailyDone[selected.id]?.streak || 0} giorni
                {dailyDone[selected.id]?.lastDay === oggiKey ? ' · oggi già fatta ✅' : ''}
              </Text>
            )}
            {!!selected && (dailyDone[selected.id]?.history || []).length > 0 && (
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Ultime sfide: {(dailyDone[selected.id]?.history || []).slice(-5).reverse()
                  .map((h) => `${h.giorno.slice(5)} ${h.evento}`).join(' · ')}
              </Text>
            )}
            <Bottone testo={`✅ Sfida fatta! (+${configRemota.points.daily} punti Lega)`}
              colori={['#FB8C00', '#E65100']} onPress={completaSfidaGiornaliera} />
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Torna domani per la nuova missione e continua la serie!</Text>
          </View>
        )}

        {screen === 'medaglie' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏅 Medaglie del profilo</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Colleziona medaglie con vittorie, pegni pagati, acqua, tornei,
              chat, regali e serie giornaliere. Mai medaglie per bere.
            </Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            {!!selected && (
              <View>
                <View style={styles.profileRow}>
                  {avatarDi(selected, 70)}
                  <View style={styles.flex}>
                    <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>{selected.name}</Text>
                    {!!selected.bio && <Text style={styles.bioText}>“{selected.bio}”</Text>}
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                      🏅 {medaglieDi(selected).filter((m) => m.sbloccata).length}/
                      {medaglieDi(selected).length} medaglie sbloccate
                    </Text>
                  </View>
                </View>
                <View style={styles.grid}>
                  {medaglieDi(selected).map((m) => (
                    <View key={m.nome}
                      style={[styles.stilePick, !m.sbloccata && styles.stilePickLocked]}>
                      <Text style={styles.premiumIcons}>{m.sbloccata ? m.emoji : '🔒'}</Text>
                      <Text style={styles.stilePickText}>{m.nome}</Text>
                      <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>{Math.min(m.valore, m.soglia)}/{m.soglia}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>
        )}

        {screen === 'festa' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎉 Festa grande</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Fino a {MAX_GIOCATORI} giocatori. Ora siete {players.length}/{MAX_GIOCATORI}.
              Aggiungi tanti nomi in una volta, separati da virgola o uno per riga.
            </Text>
            <TextInput
              style={[styles.input, { minHeight: 90 }]}
              placeholder={'Es. Marco, Sara, Luca\nGiulia, Ahmed, Sofia'}
              value={festaNames}
              multiline
              onChangeText={setFestaNames}
            />
            <Bottone testo="🎉 Aggiungi tutti alla festa" colori={['#8E24AA', '#4A148C']}
              onPress={aggiungiNomiFesta} />
            <Text style={styles.chatLabel}>Giocatori della festa ({players.length})</Text>
            <View style={styles.row}>
              {players.map((pl, i) => (
                <Pressable key={pl.id}
                  style={[styles.tab, festaTurn % Math.max(players.length, 1) === i && styles.tabActive]}
                  onPress={() => { setFestaTurn(i); setSelectedId(pl.id); setFestaSecondi(30); }}>
                  <Text style={styles.tabText}>{i + 1}. {pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.obbligo}>
              ⚡ Turno rapido: {players[festaTurn % Math.max(players.length, 1)]?.name || '-'} · {festaSecondi}s
            </Text>
            <Bottone testo={festaRunning ? '⏸️ Pausa turni rapidi' : '▶️ Turni rapidi 30 secondi'}
              colori={['#FB8C00', '#E65100']}
              onPress={() => setFestaRunning((r) => !r)} piccolo />
            <Bottone testo="⏭️ Prossimo turno" colori={['#1E88E5', '#0D47A1']}
              onPress={prossimoTurnoFesta} piccolo />
            <Bottone testo="🎲 Giocatore a sorpresa" colori={['#43A047', '#1B5E20']} piccolo
              onPress={() => {
                if (!players.length) return;
                const i = Math.floor(Math.random() * players.length);
                setFestaTurn(i); setSelectedId(players[i].id); setFestaSecondi(30);
                parla(`Tocca a ${players[i].name}!`);
                festa();
              }} />
            <Bottone testo="🎡 Obbligo per chi ha il turno" colori={['#D81B60', '#880E4F']}
              onPress={() => giraRuota(players[festaTurn % Math.max(players.length, 1)])} piccolo />
            {bloccoObbligo}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Perfetta per compleanni e Capodanno: un telefono passa di mano in mano,
              chat ed emoji restano attive durante la partita.
            </Text>
          </View>
        )}

        {screen === 'voce-comica' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎙️ Voce comica col nome</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              La voce prende in giro col nome quando uno perde, paga pegno,
              completa l’obbligo o vince. Frasi divertenti, mai offensive.
            </Text>
            <View style={styles.rowBetween}>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{voceComicaAttiva ? '🔊 Voce comica attiva' : '🔇 Voce comica spenta'}</Text>
              <Switch value={voceComicaAttiva} onValueChange={setVoceComicaAttiva} />
            </View>
            <Text style={styles.chatLabel}>Provala su: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            {!!selected && (
              <View>
                <Bottone testo={`😂 “${selected.name}, hai perso ancora!”`}
                  colori={['#D81B60', '#880E4F']}
                  onPress={() => voceComica(selected.name, 'perde')} />
                <Bottone testo="🎡 Frase quando paga pegno" colori={['#8E24AA', '#4A148C']} piccolo
                  onPress={() => voceComica(selected.name, 'paga')} />
                <Bottone testo="✅ Frase obbligo fatto" colori={['#43A047', '#1B5E20']} piccolo
                  onPress={() => voceComica(selected.name, 'fatto')} />
                <Bottone testo="🏆 Frase quando vince" colori={['#FF8F00', '#E65100']} piccolo
                  onPress={() => voceComica(selected.name, 'vince')} />
              </View>
            )}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              La frase appare anche in alto nell’app: perfetta da filmare,
              video sempre solo a scelta del giocatore.
            </Text>
          </View>
        )}

        {screen === 'citta' && (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏙️ Città contro città</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                Ogni giocatore sceglie la sua città: i punti della serata
                fanno salire la sua città in classifica. Mai punti per bere.
              </Text>
              <Text style={styles.chatLabel}>Giocatore: {selected ? selected.name : '-'}</Text>
              <View style={styles.row}>
                {players.map((pl) => (
                  <Pressable key={pl.id}
                    style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                    onPress={() => setSelectedId(pl.id)}>
                    <Text style={styles.tabText}>{pl.name}{pl.city ? ` · ${pl.city}` : ''}</Text>
                  </Pressable>
                ))}
              </View>
              {!!selected && (
                <View>
                  <Text style={styles.chatLabel}>Città di {selected.name}</Text>
                  <View style={styles.row}>
                    {CITTA_SUGGERITE.map((c) => (
                      <Pressable key={c}
                        style={[styles.langChip, selected.city === c && styles.langChipActive]}
                        onPress={() => scegliCitta(selected, c)}>
                        <Text style={styles.langChipText}>🏙️ {c}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    style={[styles.input, notteAttiva && styles.inputNotte]}
                    placeholder="Oppure scrivi la tua città"
                    value={selected.city}
                    maxLength={40}
                    onChangeText={(t) => aggiorna(selected.id, { city: t.slice(0, 40) })}
                  />
                </View>
              )}
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏆 Classifica città</Text>
              {classificaCitta.map((riga, i) => (
                <View key={riga.citta} style={[styles.player, notteAttiva && styles.playerNotte]}>
                  <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                    {i === 0 && riga.punti > 0 ? '👑 ' : `${i + 1}. `}🏙️ {riga.citta} · ⭐ {riga.punti} punti
                  </Text>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    {riga.giocatori.map((pl) => pl.name).join(', ')} · 🏅 {riga.vittorie} vittorie
                    · 🎡 {riga.obblighi} pegni pagati · 💧 {riga.acqua} bicchieri d’acqua
                  </Text>
                </View>
              ))}
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                ⚠️ Onesto: questa classifica città è locale su questo telefono,
                tra i giocatori presenti. Città contro città online vera, con
                giocatori di altre città, si attiva con server gratuito e account.
              </Text>
            </View>
          </View>
        )}

        {screen === 'obbligo-segreto' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🕵️ Obbligo segreto</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Uno solo vede l’obbligo segreto, gli altri indovinano tra le
              opzioni. Chi indovina prende +{PUNTI.obbligoSegreto} punti Lega.
              Mai punti per bere.
            </Text>
            <Text style={styles.chatLabel}>🤫 Chi sa l’obbligo segreto?</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, secretKnower?.id === pl.id && styles.tabActive]}
                  onPress={() => { setSecretKnowerId(pl.id); setSecretShown(false); }}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.chatLabel}>🕵️ Chi indovina?</Text>
            <View style={styles.row}>
              {players.filter((pl) => pl.id !== secretKnower?.id).map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, secretGuesser?.id === pl.id && styles.tabActive]}
                  onPress={() => setSecretGuesserId(pl.id)}>
                  <Text style={styles.tabText}>
                    {pl.name}{secretScore[pl.id] ? ` · 🕵️ ${secretScore[pl.id]}` : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo="🕵️ Pesca obbligo segreto" colori={['#5E35B1', '#311B92']}
              onPress={pescaObbligoSegreto} />
            {!!secretObbligo && (
              <View>
                {secretShown ? (
                  <Text style={styles.obbligo}>
                    🤫 Solo per {secretKnower?.name}: {secretObbligo}
                  </Text>
                ) : (
                  <Text style={styles.obbligo}>🤫 Obbligo segreto nascosto: gli altri non sbirciano!</Text>
                )}
                {!secretRevealed && (
                  <Bottone
                    testo={secretShown
                      ? '🙈 Nascondi obbligo segreto'
                      : `👀 Mostra solo a ${secretKnower?.name || ''}`}
                    colori={['#78909C', '#455A64']} piccolo
                    onPress={() => setSecretShown((v) => !v)} />
                )}
                <Text style={styles.chatLabel}>
                  {secretGuesser?.name}, quale è l’obbligo segreto?
                </Text>
                {secretOptions.map((opt, i) => (
                  <Bottone key={`${opt}-${i}`} testo={`${i + 1}. ${opt}`}
                    colori={[['#1E88E5', '#0D47A1'], ['#43A047', '#1B5E20'],
                      ['#FB8C00', '#E65100'], ['#D81B60', '#880E4F']][i % 4] as [string, string]}
                    onPress={() => indovinaObbligoSegreto(opt)} piccolo />
                ))}
              </View>
            )}
            {!!secretResult && <Text style={styles.obbligo}>{secretResult}</Text>}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Indovinati finora: {players.map((pl) => `${pl.name} ${secretScore[pl.id] || 0}`).join(' · ')}
            </Text>
          </View>
        )}

        {screen === 'vergogna' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>👑 Ruota della vergogna</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Gira la ruota: il perdente viene incoronato con corona buffa.
              Scheda condivisibile solo se vuole lui, con consenso.
              Nessuna foto scattata dall’app.
            </Text>
            {!!vergognaPlayer && (
              <View style={styles.trofeoGrande}>
                <Text style={styles.trofeoGrandeEmoji}>{vergognaCorona}</Text>
                <View style={{ alignItems: 'center' }}>{avatarDi(vergognaPlayer, 110)}</View>
                <Text style={styles.trofeoGrandeNome}>{vergognaPlayer.name}</Text>
                <Text style={styles.trofeoGrandeSub}>
                  {vergognaTitolo || 'In attesa di incoronazione…'}
                  {vergognaPlayer.city ? ` · 🏙️ ${vergognaPlayer.city}` : ''}
                </Text>
                <Text style={styles.trofeoGrandeAcqua}>
                  🎡 {vergognaPlayer.obblighiFatti} pegni pagati · 🏅 {vergognaPlayer.wins} vittorie
                  · 💧 {vergognaPlayer.water} bicchieri d’acqua
                </Text>
              </View>
            )}
            <Text style={styles.chatLabel}>Corona buffa</Text>
            <View style={styles.row}>
              {CORONE_BUFFI.map((c) => (
                <Pressable key={c}
                  style={[styles.avatarPick, vergognaCorona === c && styles.avatarPickActive]}
                  onPress={() => setVergognaCorona(c)}>
                  <Text style={styles.avatarPickText}>{c}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone
              testo={vergognaSpinning ? '👑 Gira, gira, gira…' : '👑 Gira la Ruota della vergogna!'}
              colori={['#FF8F00', '#E65100']}
              onPress={() => giraRuotaVergogna()} />
            {!!selected && (
              <Bottone testo={`👑 Incorona ${selected.name} (chi ha perso)`}
                colori={['#8E24AA', '#4A148C']} piccolo
                onPress={() => giraRuotaVergogna(selected)} />
            )}
            <Bottone testo="📤 Condividi scheda (solo se vuole lui)"
              colori={['#039BE5', '#01579B']} piccolo onPress={condividiSchedaVergogna} />
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Condividere è sempre a scelta del giocatore: se dice no,
              la scheda resta solo su questo telefono.
            </Text>
          </View>
        )}

        {screen === 'serata-tema' && (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎭 Serata a tema automatica</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                L’app sceglie tema, giochi consigliati, pacchetto obblighi
                e musica/ritmo della serata. Voi dovete solo giocare!
              </Text>
              <Bottone testo="🎭 Crea la serata automatica" colori={['#1E88E5', '#0D47A1']}
                onPress={creaSerataAutomatica} />
              <View style={styles.row}>
                {SERATE_AUTO.map((x) => (
                  <Pressable key={x.id}
                    style={[styles.langChip, serataAutoId === x.id && styles.langChipActive]}
                    onPress={() => {
                      setSerataAutoId(x.id);
                      setThemeId(x.temaId);
                      parla(`Serata ${x.nome}! ${x.descrizione}`);
                    }}>
                    <Text style={styles.langChipText}>{x.emoji} {x.nome}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            {!!serataAuto && (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={styles.trofeoGrandeEmoji}>{serataAuto.emoji}</Text>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>{serataAuto.nome}</Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{serataAuto.descrizione}</Text>
                <Text style={styles.chatLabel}>🎮 Giochi consigliati</Text>
                {serataAuto.giochi.map((g) => (
                  <Bottone key={g.id} testo={`${g.emoji} ${g.nome}`}
                    colori={['#43A047', '#1B5E20']} piccolo
                    onPress={() => { setScreen(g.id); setObbligo(''); }} />
                ))}
                <Text style={styles.chatLabel}>🎡 Pacchetto obblighi</Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {(TEMI.find((t) => t.id === serataAuto.temaId) || TEMI[0]).emoji}{' '}
                  {(TEMI.find((t) => t.id === serataAuto.temaId) || TEMI[0]).nome}:
                  già applicato alla ruota e al quiz.
                </Text>
                <Bottone testo="🎡 Gira la ruota della serata" colori={['#8E24AA', '#4A148C']}
                  onPress={() => { setScreen('ruota'); giraRuota(); }} piccolo />
                <Text style={styles.chatLabel}>🎵 Musica e ritmo</Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{serataAuto.musica}</Text>
                <Text style={styles.obbligo}>🥁 {serataAuto.ritmo}</Text>
                <Bottone testo="🥁 Fai partire il ritmo con la voce"
                  colori={['#D81B60', '#880E4F']} onPress={ritmoSerata} />
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Il ritmo lo canta la voce comica dell’app: battete le mani
                  a tempo e chi perde paga pegno!
                </Text>
              </View>
            )}
          </View>
        )}


        {screen === 'mascotte' && (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🦊 La mascotte di Paga Pegno!</Text>
              <Animated.View style={{ alignItems: 'center', transform: [{ translateY: mascotBounce }], marginVertical: 8 }}>
                <DadoVivo size={168} faccia={dadoFace} urgente={dadoUrgente} />
              </Animated.View>
              <Text style={styles.mascotteFace}>{mascotte.emoji}{mascotFace}</Text>
              <Text style={[styles.mascotteNome, { color: mascotte.colore }]}>{mascotte.nome}</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{mascotte.carattere}</Text>
              <View style={styles.mascotteBubble}>
                <Text style={styles.mascotteBubbleText}>💬 {mascotMsg}</Text>
              </View>
              <Bottone testo={`🎙️ ${mascotte.nome} commenta la partita`}
                colori={['#E65100', '#BF360C']} onPress={mascotteCommenta} />
              <Bottone testo={`😂 Fai ridere ${mascotte.nome}`}
                colori={['#D81B60', '#880E4F']} onPress={mascotteRide} />
              <Bottone testo={`💬 ${mascotte.nome} di’ una frase`}
                colori={['#8E24AA', '#4A148C']} piccolo
                onPress={() => mascotteDice(caso(FRASI_MASCOTTE))} />
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                {dadoParlanteAttivo ? '🎲🔊 Dado parlante attivo' : '🎲🔇 Dado parlante spento'}
              </Text>
              <Switch
                value={dadoParlanteAttivo}
                onValueChange={(v) => {
                  setDadoParlanteAttivo(v);
                  if (v) {
                    setDadoMsg('Eccomi! Commento tutto. Se uno è lento: dai, sbrigati!');
                    setDadoFace('😄');
                    parla('Eccomi! Ora parlo io! Se uno ci mette troppo, gli dico: dai, sbrigati!');
                  } else {
                    spegniAscolto('Dado spento: anche l’ascolto è spento.');
                    setDadoUrgente(false);
                    setDadoMsg('Dado zitto… per ora. Riaccendimi quando vuoi ridere!');
                    setDadoFace('🤐');
                  }
                }}
              />
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                🎙️ Voce come un umano: l’app sceglie da sola la voce
                italiana più naturale del tuo telefono, con pause ed
                espressioni da persona vera, comica ma chiarissima e mai
                robotica. Se sul telefono ci sono voci italiane migliori
                da scaricare nelle impostazioni, il dado userà quelle.
              </Text>
              <Bottone testo="🎙️ Prova la voce umana del dado"
                colori={['#00897B', '#004D40']} piccolo
                onPress={() => {
                  const chi = selected || players[0];
                  dadoDice(
                    `Ciao ${chi ? chi.name : 'campione'}! Dai, giochiamo: chi perde paga pegno!`,
                    '😄',
                  );
                }} />
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Il dado reagisce a tutti i giocatori, sempre col nome:
                vittorie, sconfitte, obblighi, messaggi e regali in chat.
                Se uno ci mette più di circa 20 secondi a rispondere o a
                fare l’obbligo, il dado dice «Dai, sbrigati!» con voce
                comica e chiara, e richiama sempre più buffo. Appena
                tocca lo schermo o fa l’obbligo, si ferma subito.
              </Text>
              <Bottone testo="🎲 Prova: «Dai, sbrigati!»"
                colori={['#FB8C00', '#E65100']} piccolo
                onPress={() => {
                  const chi = selected || players[0];
                  dadoDice(
                    fraseComica(FRASI_SBRIGATI[0], chi ? chi.name : 'Campione'),
                    '⏰', true,
                  );
                }} />
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎙️ Il dado ascolta (consenso di tutti)</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
Solo col consenso di tutti: ascolta e commenta ogni tanto, con calma. Battute comiche, mai offensive.
              </Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
🔒 Spia rossa sempre visibile. Spegnimento immediato. Nessuna registrazione o parola salvata.
              </Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
😤 Con chi non collabora: un po’ grintoso, sempre comico. Mai insulti.
              </Text>
              <Bottone testo="😤 Prova: dado grintoso con chi non collabora"
                colori={['#D84315', '#BF360C']} piccolo
                onPress={() => {
                  const chi = selected || players[0];
                  dadoDice(
                    fraseComica(FRASI_DADO_GRINTOSO, chi ? chi.name : 'Campione'),
                    '😤', true,
                  );
                }} />
              {!!ascoltoStato && (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{ascoltoStato}</Text>
              )}
              {ascoltoAttivo || ascoltoVuoleRef.current ? (
                <Bottone testo="🔴 SPEGNI SUBITO L’ASCOLTO"
                  colori={['#C62828', '#7F0000']}
                  onPress={() => spegniAscolto()} />
              ) : (
                <Bottone testo="🎙️ Accendi l’ascolto (serve il consenso di tutti)"
                  colori={['#00897B', '#004D40']}
                  onPress={chiediConsensoAscolto} />
              )}
              <Bottone testo="😜 Prova: il dado prende in giro un giocatore col nome"
                colori={['#8E24AA', '#4A148C']} piccolo
                onPress={() => {
                  const chi = players.length ? caso(players) : selected;
                  dadoDice(
                    fraseComica(FRASI_PRESA_IN_GIRO_NOME, chi ? chi.name : 'Campione'),
                    '😜',
                  );
                }} />
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>👀 Il dado vivo: occhi e bocca veri</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
Guarda, sbatte le palpebre, ride e fa il grintoso buffo.
              </Text>
              <View style={styles.row}>
                <Bottone testo="😂 Faccelo ridere" colori={['#D81B60', '#880E4F']} piccolo
                  onPress={() => dadoDice('Ah ah ah! Occhi, bocca e risate: sono vivo, ragazzi!', '🤣')} />
                <Bottone testo="😤 Faccia grintosa" colori={['#D84315', '#BF360C']} piccolo
                  onPress={() => dadoDice('Oh! Collaborare, prego! Scherzo… ma mica tanto!', '😤', true)} />
                <Bottone testo="😴 Faccelo dormire" colori={['#311B92', '#1A237E']} piccolo
                  onPress={() => dadoDice('Cinque minuti di pisolino… svegliatemi quando tocca pagare pegno.', '😴')} />
              </View>
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🗣️ Voci del dado a scelta</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
Tocca una voce per provarla subito.
              </Text>
              <View style={styles.row}>
                {VOCI_DADO.map((v) => (
                  <Pressable key={v.id}
                    style={[styles.langChip, voceDadoId === v.id && styles.langChipActive]}
                    onPress={() => scegliVoceDado(v)}>
                    <Text style={styles.langChipText}>{v.emoji} {v.nome}{voceDadoId === v.id ? ' ✓' : ''}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                {(VOCI_DADO.find((v) => v.id === voceDadoId) || VOCI_DADO[0]).descrizione}.
                Se il telefono ha più voci italiane, ogni personaggio
                usa una voce diversa.
              </Text>
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>💬 Parla col dado</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Fai una domanda al dado, scritta o a voce: risponde
                sempre comico e chiama i giocatori per nome. A voce il
                microfono si accende solo col tuo consenso, per la
                domanda, e si spegne subito: nessuna registrazione.
              </Text>
              <View style={styles.row}>
                {['Chi sta vincendo?', 'Fammi ridere', 'Chi paga pegno?', 'Come stai?'].map((q) => (
                  <Pressable key={q} style={styles.quickChip}
                    onPress={() => { setDomandaDado(q); rispondiDado(q); }}>
                    <Text style={styles.quickChipText}>{q}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                style={[styles.input, notteAttiva && styles.inputNotte]}
                placeholder="Scrivi la domanda per il dado…"
                value={domandaDado}
                maxLength={160}
                onChangeText={setDomandaDado}
              />
              <Bottone testo="🎲 Chiedi al dado" colori={['#8E24AA', '#4A148C']}
                onPress={() => rispondiDado(domandaDado)} />
              <Bottone testo="🎙️ Chiedi a voce (microfono solo col consenso)"
                colori={['#00897B', '#004D40']} piccolo onPress={chiediDadoAVoce} />
              {!!rispostaDado && (
                <View style={styles.mascotteBubble}>
                  <Text style={styles.mascotteBubbleText}>🎲 {rispostaDado}</Text>
                </View>
              )}
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📖 Storia della serata</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                A fine serata il dado racconta tutto: campione, re dei
                pegni, Campione d’acqua, Re degli shot con acqua e
                pausa, e chi sta preparando la rimonta.
              </Text>
              <Bottone testo="📖 Racconta la storia della serata"
                colori={['#6A1B9A', '#311B92']} onPress={raccontaStoriaSerata} />
              {!!storiaSerata && (
                <View style={styles.mascotteBubble}>
                  <Text style={styles.mascotteBubbleText}>{storiaSerata}</Text>
                </View>
              )}
              <Bottone testo="📤 Condividi la storia" colori={['#1E88E5', '#0D47A1']} piccolo
                onPress={async () => {
                  const testo = storiaSerata || 'Serata Paga Pegno! in corso: chi perde paga pegno, chi ride vince sempre!';
                  try { await Share.share({ message: `🎲 Paga Pegno! ${testo} #PagaPegno #ChiPerdePaga`, title: 'Storia della serata' }); }
                  catch (e) { Alert.alert('Storia pronta da copiare', testo); }
                }} />
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🥺 Dado geloso</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Se non giocate da un po’ il dado si ingelosisce e vi
                chiama con una notifica locale comica: al ritorno
                nell’app dopo tante ore, o se nessuno tocca niente per
                10 minuti. Notifiche push vere con server e account.
              </Text>
              <View style={styles.rowBetween}>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {dadoGelosoAttivo ? '🥺 Dado geloso attivo' : '😴 Dado geloso spento'}
                </Text>
                <Switch value={dadoGelosoAttivo} onValueChange={setDadoGelosoAttivo} />
              </View>
              <Bottone testo="🥺 Prova: il dado geloso vi chiama"
                colori={['#D81B60', '#880E4F']} piccolo
                onPress={() => dadoGelosoDice('prova')} />
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>✏️ Scegli il nome della mascotte</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Proposte pronte: tocca quella che ti piace. La mascotte parla,
                ride e commenta la partita con la voce comica, e resta scelta
                su questo telefono.
              </Text>
              <View style={styles.row}>
                {MASCOTTE.map((m) => (
                  <Pressable key={m.id}
                    style={[styles.langChip, mascotId === m.id && styles.langChipActive]}
                    onPress={() => scegliMascotte(m)}>
                    <Text style={styles.langChipText}>{m.emoji} {m.nome}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                {mascotte.nome} commenta anche da sola quando uno perde,
                paga pegno, completa l’obbligo o vince: guarda in alto nell’app!
              </Text>
            </View>
          </View>
        )}

        {screen === 'verita-estrema' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🚀 Verità o Obbligo estrema</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Livelli sempre più folli, ma sicuri: mai pericoloso, mai alcol
              obbligato, mai cose che fanno male. Solo teatro e risate!
            </Text>
            <Text style={styles.chatLabel}>Livello</Text>
            <View style={styles.row}>
              {LIVELLI_ESTREMI.map((l) => (
                <Pressable key={l.id}
                  style={[styles.tab, extremeLevelId === l.id && styles.tabActive]}
                  onPress={() => {
                    setExtremeLevelId(l.id);
                    setExtremeText('');
                    parla(`Livello ${l.nome}! ${l.descrizione}`);
                  }}>
                  <Text style={styles.tabText}>{l.emoji} {l.nome} · +{l.punti}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>{livelloEstremo.descrizione}</Text>
            <Text style={styles.chatLabel}>Tocca a: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo={`🤫 Verità ${livelloEstremo.nome}`}
              colori={['#039BE5', '#01579B']} onPress={() => pescaEstrema('verita')} />
            <Bottone testo={`🚀 Obbligo ${livelloEstremo.nome}`}
              colori={['#6A1B9A', '#311B92']} onPress={() => pescaEstrema('obbligo')} />
            {!!extremeText && (
              <View>
                <Text style={styles.obbligo}>
                  {extremeKind === 'verita' ? '🤫' : '🚀'} {selected?.name}: {extremeText}
                </Text>
                <Bottone testo={`✅ Fatto! +${livelloEstremo.punti} punti Lega`}
                  colori={['#43A047', '#1B5E20']} onPress={completaEstrema} />
                <Bottone testo="🔊 Ascolta a voce" colori={['#0277BD', '#01579B']} piccolo
                  onPress={() => parla(extremeText)} />
              </View>
            )}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Se una verità o un obbligo non ti va, passa senza problemi:
              qui si ride, nessuno è obbligato a fare cose che non vuole.
            </Text>
          </View>
        )}

        {screen === 'famiglie' && (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏠 Classifica famiglie</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                Ogni giocatore sceglie la sua famiglia: i punti della serata
                fanno salire la famiglia in classifica. Perfetta la domenica,
                famiglia contro famiglia! Mai punti per bere.
              </Text>
              <Text style={styles.chatLabel}>Giocatore: {selected ? selected.name : '-'}</Text>
              <View style={styles.row}>
                {players.map((pl) => (
                  <Pressable key={pl.id}
                    style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                    onPress={() => setSelectedId(pl.id)}>
                    <Text style={styles.tabText}>{pl.name}{pl.family ? ` · ${pl.family}` : ''}</Text>
                  </Pressable>
                ))}
              </View>
              {!!selected && (
                <View>
                  <Text style={styles.chatLabel}>Famiglia di {selected.name}</Text>
                  <View style={styles.row}>
                    {FAMIGLIE_SUGGERITE.map((f) => (
                      <Pressable key={f}
                        style={[styles.langChip, selected.family === f && styles.langChipActive]}
                        onPress={() => scegliFamiglia(selected, f)}>
                        <Text style={styles.langChipText}>{f}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    style={[styles.input, notteAttiva && styles.inputNotte]}
                    placeholder="Oppure scrivi il nome della tua famiglia"
                    value={selected.family}
                    maxLength={40}
                    onChangeText={(t) => aggiorna(selected.id, { family: t.slice(0, 40) })}
                  />
                </View>
              )}
            </View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏆 Famiglie in classifica</Text>
              {classificaFamiglie.map((riga, i) => (
                <View key={riga.famiglia} style={[styles.player, notteAttiva && styles.playerNotte]}>
                  <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                    {i === 0 && riga.punti > 0 ? '👑 ' : `${i + 1}. `}{riga.famiglia} · ⭐ {riga.punti} punti
                  </Text>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    {riga.giocatori.map((pl) => pl.name).join(', ')} · 🏅 {riga.vittorie} vittorie
                    · 🎡 {riga.obblighi} pegni pagati · 💧 {riga.acqua} bicchieri d’acqua
                    · 🏅 Lega {riga.puntiStagione} punti
                  </Text>
                </View>
              ))}
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                ⚠️ Onesto: questa classifica famiglie è locale su questo
                telefono, tra i giocatori presenti. Famiglie online vere si
                attivano con server gratuito e account.
              </Text>
            </View>
          </View>
        )}

        {screen === 'obbligo-mondiale' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🌍 Obbligo del giorno mondiale</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Oggi, {formattaGiorno(premiumNow)}, tutto il mondo fa lo
              stesso obbligo: lo sceglie la data, uguale su ogni telefono
              con Paga Pegno!. Domani ce n’è uno nuovo!
            </Text>
            <Text style={styles.trofeoGrandeEmoji}>🌍</Text>
            <Text style={styles.obbligo}>{obbligoMondoOggi}</Text>
            <Bottone testo="🔊 Ascolta a voce" colori={['#0277BD', '#01579B']} piccolo
              onPress={() => parla(`Obbligo del giorno mondiale! ${obbligoMondoOggi}`)} />
            <Text style={styles.chatLabel}>Chi lo ha fatto: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>
                    {pl.name}{worldDone[pl.id] === oggiKey ? ' ✅' : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!!selected && worldDone[selected.id] === oggiKey ? (
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                ✅ {selected.name} ha già fatto l’obbligo mondiale di oggi.
                Torna domani per il prossimo, uguale per tutto il mondo!
              </Text>
            ) : (
              <Bottone testo={`✅ Fatto! +${PUNTI.obbligoMondiale} punti Lega`}
                colori={['#43A047', '#1B5E20']} onPress={completaObbligoMondiale} />
            )}
            <Bottone testo="🌍 Condividi l’obbligo di oggi"
              colori={['#0277BD', '#01579B']} piccolo onPress={condividiObbligoMondiale} />
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Condividilo con amici e famiglia: più gente lo fa oggi,
              più il mondo ride insieme. Mai punti per bere.
            </Text>
          </View>
        )}

        {screen === 'senza-telefono' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📵 Modalità senza telefono</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Telefono in mezzo al tavolo, schermo in su: {mascotte.nome} parla
              a voce turni e obblighi, voi giocate guardandovi negli occhi,
              non lo schermo. Bottoni grandi, niente da leggere!
            </Text>
            {!noPhoneStarted ? (
              <Bottone testo="📵 Avvia: telefono in mezzo!"
                colori={['#263238', '#000000']} onPress={avviaSenzaTelefono} />
            ) : (
              <View>
                <Animated.Text
                  style={[styles.mascotteFace, { transform: [{ translateY: mascotBounce }] }]}>
                  {mascotte.emoji}
                </Animated.Text>
                <Text style={styles.senzaTelefonoNome}>
                  Tocca a {noPhonePlayer ? noPhonePlayer.name : '-'}!
                </Text>
                {!!noPhoneText && <Text style={styles.obbligo}>{noPhoneText}</Text>}
                <Bottone testo="✅ FATTO! Prossimo turno"
                  colori={['#43A047', '#1B5E20']} onPress={fattoSenzaTelefono} />
                <Bottone testo="🔊 Ripeti a voce" colori={['#0277BD', '#01579B']}
                  onPress={() => {
                    if (noPhonePlayer) {
                      parla(`Tocca a ${noPhonePlayer.name}! ${noPhoneText ? `Il tuo obbligo è: ${noPhoneText}` : ''}`);
                    }
                  }} />
                <Bottone testo="🎲 Altro obbligo a sorpresa"
                  colori={['#8E24AA', '#4A148C']} piccolo
                  onPress={() => annunciaTurnoSenzaTelefono(noPhoneTurn)} />
                <Bottone testo="⏹️ Ferma la modalità senza telefono"
                  colori={['#263238', '#000000']} piccolo
                  onPress={() => {
                    setNoPhoneStarted(false);
                    setNoPhoneText('');
                    parla('Modalità senza telefono finita. Bravi tutti!');
                  }} />
              </View>
            )}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Trucco: alzate il volume, così {mascotte.nome} si sente da tutto
              il tavolo. La chat con emoji resta attiva per chi vuole.
            </Text>
          </View>
        )}

        {screen === 'coppia' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>💕 Modalità coppia</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Romantica e divertente per due: verità dolci e obblighi dolci,
              sempre sicuri e solo se volete entrambi. Zero imbarazzo forzato,
              solo risate e cuoricini!
            </Text>
            <Text style={styles.chatLabel}>Primo della coppia: {coppiaA ? coppiaA.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, coppiaA?.id === pl.id && styles.tabActive]}
                  onPress={() => setCoupleAId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.chatLabel}>Secondo della coppia: {coppiaB ? coppiaB.name : '-'}</Text>
            <View style={styles.row}>
              {players.filter((pl) => pl.id !== coppiaA?.id).map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, coppiaB?.id === pl.id && styles.tabActive]}
                  onPress={() => setCoupleBId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo="💕 Verità dolce di coppia"
              colori={['#EC407A', '#AD1457']} onPress={() => pescaCoppia('verita')} />
            <Bottone testo="💕 Obbligo dolce di coppia"
              colori={['#D81B60', '#880E4F']} onPress={() => pescaCoppia('obbligo')} />
            {!!coupleText && (
              <View>
                <Text style={styles.obbligo}>
                  {coupleKind === 'verita' ? '🤫💕' : '💕'} {coppiaA?.name} e {coppiaB?.name}: {coupleText}
                </Text>
                <Bottone testo={`✅ Fatto insieme! +${PUNTI.coppia} punti Lega a testa`}
                  colori={['#43A047', '#1B5E20']} onPress={completaCoppia} />
                <Bottone testo="🔊 Ascolta a voce" colori={['#0277BD', '#01579B']} piccolo
                  onPress={() => parla(coupleText)} />
              </View>
            )}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Se una verità o un obbligo non vi va, pescatene un altro senza
              problemi: in coppia si ride insieme, mai forzati.
            </Text>
          </View>
        )}

        {screen === 'ruota-premi' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎁 Ruota premi giornaliera</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Una volta al giorno giri la ruota e vinci punti Lega oppure un
              dado o uno sfondo speciale sbloccato per 24 ore. Torna domani
              per girare di nuovo!
            </Text>
            <Text style={styles.trofeoGrandeEmoji}>{wheelPrizeSpinning ? '🎡' : '🎁'}</Text>
            <View style={styles.row}>
              {PREMI_RUOTA.map((premio) => (
                <Pressable key={premio.id}
                  style={[styles.langChip, wheelReward.prizeId === premio.id && ruotaPremiFattaOggi && styles.langChipActive]}
                  onPress={() => parla(`${premio.nome}. ${ruotaPremiFattaOggi ? 'Ruota già girata oggi.' : 'Gira la ruota per provare a vincerlo!'}`)}>
                  <Text style={styles.langChipText}>{premio.emoji} {premio.nome}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.chatLabel}>Chi gira oggi: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            {!!wheelPrizeMsg && <Text style={styles.obbligo}>{wheelPrizeMsg}</Text>}
            {ruotaPremiFattaOggi ? (
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                ✅ Ruota già girata oggi: {wheelReward.playerName} ha vinto {wheelReward.prizeName}.
                Torna domani per il prossimo giro!
              </Text>
            ) : (
              <Bottone testo={wheelPrizeSpinning ? '🎡 Sta girando…' : '🎁 Gira la ruota premi!'}
                colori={['#FB8C00', '#E65100']} onPress={giraRuotaPremi} />
            )}
            {(dadoTemporaneoAttivo || sfondoTemporaneoAttivo) && (
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                ✨ Sblocco temporaneo attivo:
                {dadoTemporaneoAttivo ? ` dado speciale fino al ${formattaData(wheelReward.tempDiceUntil)}` : ''}
                {dadoTemporaneoAttivo && sfondoTemporaneoAttivo ? ' ·' : ''}
                {sfondoTemporaneoAttivo ? ` sfondo speciale fino al ${formattaData(wheelReward.tempBgUntil)}` : ''}.
                Poi torna tutto come prima, senza perdere la scelta salvata.
              </Text>
            )}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Giri totali su questo telefono: {wheelReward.spins}. Mai premi per bere:
              qui si vincono solo punti, dadi e sfondi.
            </Text>
          </View>
        )}

        {screen === 'sfida-1vs1' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>⚔️ Sfida 1 contro 1 mondiale</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Sfida uno sconosciuto che parla la tua lingua
              ({linguaDi(appLanguage).flag} {linguaDi(appLanguage).nome}), primo a
              3 round vince e prende +{PUNTI.sfida1vs1} punti Lega.
            </Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              ⚠️ Onesto: la sfida mondiale vera tra telefoni diversi si attiva
              con server gratuito e account, così l’app ti abbina a una persona
              vera della tua lingua. Intanto puoi sfidare subito un amico
              presente qui, con le stesse sfide rapide.
            </Text>
            <Text style={styles.chatLabel}>Sfida nella lingua</Text>
            <View style={styles.row}>
              {LINGUE.map((l) => (
                <Pressable key={l.code}
                  style={[styles.langChip, appLanguage === l.code && styles.langChipActive]}
                  onPress={() => setAppLanguage(l.code)}>
                  <Text style={styles.langChipText}>{l.flag} {l.nome}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.chatLabel}>Giocatore 1: {duelloA ? duelloA.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, duelloA?.id === pl.id && styles.tabActive]}
                  onPress={() => setDuelAId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.chatLabel}>Giocatore 2: {duelloB ? duelloB.name : '-'}</Text>
            <View style={styles.row}>
              {players.filter((pl) => pl.id !== duelloA?.id).map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, duelloB?.id === pl.id && styles.tabActive]}
                  onPress={() => setDuelBId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo="⚔️ Inizia la sfida 1 contro 1"
              colori={['#5E35B1', '#311B92']} onPress={avviaDuello} />
            {!!duelText && (
              <View>
                <Text style={styles.senzaTelefonoNome}>
                  {duelloA?.name} {duelScore[0]} — {duelScore[1]} {duelloB?.name}
                </Text>
                <Text style={styles.obbligo}>{duelText}</Text>
                {!!duelWinner ? (
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    🏆 {duelWinner} vince la sfida 1 contro 1 e prende
                    +{PUNTI.sfida1vs1} punti Lega!
                  </Text>
                ) : (
                  <View>
                    <Text style={styles.chatLabel}>Chi ha vinto il round?</Text>
                    <Bottone testo={`🏅 Round a ${duelloA?.name || 'Giocatore 1'}`}
                      colori={['#1E88E5', '#0D47A1']} onPress={() => puntoDuello(0)} />
                    <Bottone testo={`🏅 Round a ${duelloB?.name || 'Giocatore 2'}`}
                      colori={['#E53935', '#B71C1C']} onPress={() => puntoDuello(1)} />
                    <Bottone testo="🎲 Cambia sfida del round"
                      colori={['#8E24AA', '#4A148C']} piccolo onPress={nuovaSfidaDuello} />
                  </View>
                )}
              </View>
            )}
            <Bottone testo="🌍 Vai all’Online per lingua"
              colori={['#0277BD', '#01579B']} piccolo onPress={() => setScreen('online')} />
          </View>
        )}

        {screen === 'compleanno' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎂 Compleanno speciale</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Oggi si festeggia il festeggiato: torta, coriandoli, voce che
              canta tanti auguri e obblighi dolci per tutti gli altri!
            </Text>
            <Text style={styles.chatLabel}>Chi è il festeggiato?</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, festeggiato?.id === pl.id && styles.tabActive]}
                  onPress={() => { setBirthdayId(pl.id); setBirthdayText(''); }}>
                  <Text style={styles.tabText}>🎂 {pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.trofeoGrandeEmoji}>🎂🥳🎈</Text>
            {!!festeggiato && (
              <Text style={styles.senzaTelefonoNome}>Tanti auguri {festeggiato.name}!</Text>
            )}
            <Bottone testo="🎂 Celebra: torta, coriandoli e auguri a voce!"
              colori={['#E91E63', '#AD1457']} onPress={celebraCompleanno} />
            <Text style={styles.chatLabel}>Chi fa l’obbligo per il festeggiato: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo="🎉 Obbligo di compleanno per gli altri"
              colori={['#FB8C00', '#E65100']} onPress={pescaObbligoCompleanno} />
            {!!birthdayText && (
              <View>
                <Text style={styles.obbligo}>{birthdayText}</Text>
                <Bottone testo={`✅ Fatto! +${PUNTI.compleanno} punti Lega`}
                  colori={['#43A047', '#1B5E20']} onPress={completaCompleanno} />
                <Bottone testo="🔊 Ascolta a voce" colori={['#0277BD', '#01579B']} piccolo
                  onPress={() => parla(birthdayText)} />
              </View>
            )}
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Foto e video solo se il festeggiato vuole: il bottone video
              TikTok resta sempre a scelta, mai obbligatorio.
            </Text>
          </View>
        )}

        {screen === 'bambini' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🧸 Bambini e famiglia</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Modalità sicura per tutti: zero alcol in tutta l’app, obblighi
              dolci, domande gentili e quiz facili. Perfetta con bambini,
              nonni e tutta la famiglia!
            </Text>
            <View style={styles.rowBetween}>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                {kidsMode ? '🧸 Modalità bambini attiva: zero alcol' : '🧸 Modalità bambini spenta'}
              </Text>
              <Switch value={kidsMode} onValueChange={cambiaModalitaBambini} />
            </View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Con la modalità attiva, la ruota e gli altri giochi pescano solo
              obblighi dolci da bambini e il quiz diventa facile. L’alcol è
              bloccato finché non la spegni tu.
            </Text>
            <Text style={styles.chatLabel}>Tocca a: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            <Bottone testo="🌈 Domanda dolce"
              colori={['#039BE5', '#01579B']} onPress={() => pescaBambini('verita')} />
            <Bottone testo="🧸 Obbligo dolce"
              colori={['#43A047', '#1B5E20']} onPress={() => pescaBambini('obbligo')} />
            {!!kidsText && (
              <View>
                <Text style={styles.obbligo}>
                  {kidsKind === 'verita' ? '🌈' : '🧸'} {selected?.name}: {kidsText}
                </Text>
                <Bottone testo={`✅ Fatto! +${PUNTI.bambini} punti Lega`}
                  colori={['#43A047', '#1B5E20']} onPress={completaBambini} />
                <Bottone testo="🔊 Ascolta a voce" colori={['#0277BD', '#01579B']} piccolo
                  onPress={() => parla(kidsText)} />
              </View>
            )}
            <Bottone testo="❓ Quiz facile per bambini"
              colori={['#F9A825', '#F57F17']} piccolo
              onPress={() => { if (!kidsMode) cambiaModalitaBambini(true); setScreen('quiz'); }} />
          </View>
        )}

        {screen === 'bar' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🍻 Bar e pub: tavolo contro tavolo</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Serata al locale: due tavoli si sfidano, primo a 5 vince la
              corona del locale. Il tavolo perdente paga pegno insieme!
              Mai punti per bere: qui si vince giocando.
            </Text>
            <Text style={styles.chatLabel}>Nome tavolo / locale 1</Text>
            <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} value={barNameA}
              onChangeText={(t) => setBarNameA(t.slice(0, 30))} placeholder="Es. Bar Centrale" />
            <Text style={styles.chatLabel}>Nome tavolo / locale 2</Text>
            <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} value={barNameB}
              onChangeText={(t) => setBarNameB(t.slice(0, 30))} placeholder="Es. Pub del Porto" />
            <Text style={styles.obbligo}>{barNameA} {barScore[0]} — {barScore[1]} {barNameB}</Text>
            {!!barWinner && <Text style={styles.obbligo}>👑 {barWinner} vince la serata bar!</Text>}
            <Bottone testo="🎲 Nuova sfida tra tavoli" colori={['#6D4C41', '#3E2723']} onPress={sfidaBar} />
            {!!barText && (
              <View>
                <Text style={styles.obbligo}>🍻 {barText}</Text>
                <Bottone testo={`🏆 Vince ${barNameA}`} colori={['#43A047', '#1B5E20']} onPress={() => vinceTavoloBar(0)} />
                <Bottone testo={`🏆 Vince ${barNameB}`} colori={['#1E88E5', '#0D47A1']} onPress={() => vinceTavoloBar(1)} />
                <Bottone testo="🔊 Ascolta a voce" colori={['#0277BD', '#01579B']} piccolo onPress={() => parla(barText)} />
              </View>
            )}
            <Bottone testo="🔄 Nuova serata (0-0)" colori={['#FB8C00', '#E65100']} piccolo
              onPress={() => { setBarScore([0, 0]); setBarWinner(''); setBarText(''); parla('Nuova serata bar! Zero a zero, vinca il migliore!'); }} />
            <Bottone testo="🏪 Classifica locali" colori={['#00838F', '#004D40']} piccolo onPress={() => setScreen('locali')} />
          </View>
        )}

        {screen === 'locali' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏪 Classifica locali e bar</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Ogni giocatore scrive il suo locale e la sua città: i punti
              Lega dei giocatori si sommano per locale. Bar di Pavia contro
              bar di Milano! Per ora classifica su questo telefono: online
              vera tra locali e città arriva con server e account.
            </Text>
            <Text style={styles.chatLabel}>Giocatore: {selected ? selected.name : '-'}</Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id} style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>
            {!!selected && (
              <View>
                <Text style={styles.chatLabel}>Locale/bar di {selected.name}</Text>
                <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} value={selected.locale}
                  onChangeText={(t) => aggiorna(selected.id, { locale: t.slice(0, 40) })}
                  placeholder="Es. Bar Centrale" />
                <Text style={styles.chatLabel}>Città di {selected.name}</Text>
                <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} value={selected.city}
                  onChangeText={(t) => aggiorna(selected.id, { city: t.slice(0, 40) })}
                  placeholder="Es. Pavia" />
              </View>
            )}
            {(() => {
              const mappa = new Map<string, { nome: string; citta: string; punti: number; membri: string[] }>();
              players.forEach((pl) => {
                if (!pl.locale) return;
                const chiave = `${pl.locale.toLowerCase()}|${(pl.city || '').toLowerCase()}`;
                const voce = mappa.get(chiave) || { nome: pl.locale, citta: pl.city || '', punti: 0, membri: [] };
                voce.punti += puntiStagione(pl);
                voce.membri.push(pl.name);
                mappa.set(chiave, voce);
              });
              const locali = [...mappa.values()].sort((a, b) => b.punti - a.punti);
              if (!locali.length) return (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Nessun locale ancora: scrivi sopra il locale di ogni giocatore e la classifica nasce da sola.
                </Text>
              );
              return locali.map((l, i) => (
                <Text key={`${l.nome}-${l.citta}`} style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {i === 0 ? '👑' : `${i + 1}.`} 🏪 {l.nome}{l.citta ? ` · ${l.citta}` : ''} — {l.punti} punti Lega ({l.membri.join(', ')})
                </Text>
              ));
            })()}
            <Bottone testo="🍻 Sfida tavolo contro tavolo" colori={['#6D4C41', '#3E2723']} piccolo onPress={() => setScreen('bar')} />
          </View>
        )}

        {screen === 'viaggio' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🚗 Viaggio a voce</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Giochi rapidi in macchina e treno, solo a voce: la mascotte
              parla, voi guardate la strada. Chi guida non tocca il telefono!
            </Text>
            <Text style={styles.obbligo}>
              Tocca a: {players[travelTurn % Math.max(players.length, 1)]?.name || '-'}
            </Text>
            {players.map((pl) => (
              <Text key={pl.id} style={[styles.text, notteAttiva && styles.testoNotte]}>
                🚗 {pl.name}: {travelScore[pl.id] || 0} round vinti
              </Text>
            ))}
            <Bottone testo="🎲 Nuova sfida viaggio" colori={['#0277BD', '#01579B']} onPress={sfidaViaggio} />
            {!!travelText && (
              <View>
                <Text style={styles.obbligo}>🚗 {travelText}</Text>
                <Bottone testo={`✅ Fatto! +${PUNTI.viaggio} punti Lega`} colori={['#43A047', '#1B5E20']} onPress={vinceViaggio} />
                <Bottone testo="⏭️ Passa turno" colori={['#FB8C00', '#E65100']} piccolo onPress={passaViaggio} />
                <Bottone testo="🔊 Ripeti a voce" colori={['#5E35B1', '#311B92']} piccolo onPress={() => parla(travelText)} />
              </View>
            )}
          </View>
        )}

        {screen === 'online' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>🌍 Partite Online</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Online giochi con persone che parlano la tua lingua: scegli la lingua,
              l’app cerca stanze e giocatori nella stessa lingua.
            </Text>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>La tua lingua</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                {miaLingua.flag} {miaLingua.nome} ({miaLingua.nativo})
                {selected ? ` · giocatore scelto: ${selected.name}` : ''}
              </Text>
              <View style={styles.row}>
                {LINGUE.map((l) => (
                  <Pressable
                    key={l.code}
                    style={[styles.langChip, appLanguage === l.code && styles.langChipActive]}
                    onPress={() => scegliLinguaApp(l.code)}
                  >
                    <Text style={styles.langChipText}>{l.flag} {l.nome}</Text>
                  </Pressable>
                ))}
              </View>
              <Bottone
                testo={onlineSearching ? '🔎 Sto cercando...' : `🔎 Cerca partita in ${miaLingua.nome}`}
                colori={['#00897B', '#004D40']}
                onPress={cercaPartitaOnline}
              />
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                ⚠️ Onesto: la schermata e il filtro lingua sono pronti, ma il collegamento vero
                con altre persone (matchmaking) si attiva con server gratuito e account email.
                Nessuna stanza qui sotto è di persone vere: sono esempi di anteprima.
              </Text>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>Stanze per lingua</Text>
              <Text style={styles.chatLabel}>Filtro lingua</Text>
              <View style={styles.row}>
                <Pressable
                  style={[styles.langChip, onlineFilter === 'mia' && styles.langChipActive]}
                  onPress={() => setOnlineFilter('mia')}
                >
                  <Text style={styles.langChipText}>{miaLingua.flag} Solo la mia lingua</Text>
                </Pressable>
                <Pressable
                  style={[styles.langChip, onlineFilter === 'tutte' && styles.langChipActive]}
                  onPress={() => setOnlineFilter('tutte')}
                >
                  <Text style={styles.langChipText}>🌍 Tutte le lingue</Text>
                </Pressable>
                {LINGUE.map((l) => (
                  <Pressable
                    key={l.code}
                    style={[styles.langChip, onlineFilter === l.code && styles.langChipActive]}
                    onPress={() => setOnlineFilter(l.code)}
                  >
                    <Text style={styles.langChipText}>{l.flag} {l.nome}</Text>
                  </Pressable>
                ))}
              </View>

              {stanzeVisibili.length === 0 ? (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  Nessuna stanza di anteprima in questa lingua: quando l’online sarà attivo,
                  qui vedrai le stanze vere dei giocatori che parlano {linguaDi(filtroOnlineCodice).nome}.
                </Text>
              ) : (
                stanzeVisibili.map((st) => {
                  const l = linguaDi(st.lingua);
                  return (
                    <View key={st.id} style={styles.roomCard}>
                      <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>{st.nome}</Text>
                      <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{st.gioco} · {st.modalita}</Text>
                      <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                        {l.flag} Lingua: {l.nome} ({l.nativo}) · 👥 Giocatori: {st.giocatori}/{st.max}
                      </Text>
                      <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Anteprima: stanza di esempio, non di persone vere.</Text>
                      <Bottone
                        testo="Entra nella stanza (con l’online)"
                        colori={['#78909C', '#455A64']}
                        piccolo
                        onPress={() =>
                          Alert.alert(
                            '🌍 Online quasi pronto',
                            'Stanze vere: servono server e account email. Prossimo passo, gratis.',
                          )
                        }
                      />
                    </View>
                  );
                })
              )}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>I tuoi giocatori e le loro lingue</Text>
              {players.map((p) => (
                <View key={p.id} style={styles.profileRow}>
                  {avatarDi(p, 46)}
                  <View style={styles.flex}>
                    <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>{p.name}</Text>
                    {!!p.bio && <Text style={styles.bioText}>“{p.bio}”</Text>}
                    <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                      {linguaDi(p.language).flag} {linguaDi(p.language).nome} ({linguaDi(p.language).nativo})
                    </Text>
                  </View>
                </View>
              ))}
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                La lingua di ogni giocatore si cambia in Serata, nel suo profilo.
              </Text>
            </View>
          </View>
        )}

        {screen === 'amici' && (
          <View>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>👥 Amici e inviti</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Lista amici salvata su questo telefono. Invita con codice e testo pronto da
                condividere dove vuoi. Amici veri tra telefoni diversi si collegano con account e server gratuito.
              </Text>
              <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} placeholder="Nome amico" value={friendName}
                onChangeText={setFriendName} maxLength={40} />
              <Text style={styles.chatLabel}>Lingua dell’amico</Text>
              <View style={styles.row}>
                {LINGUE.map((l) => (
                  <Pressable key={l.code}
                    style={[styles.tab, friendLanguage === l.code && styles.tabActive]}
                    onPress={() => setFriendLanguage(l.code)}>
                    <Text style={styles.tabText}>{l.flag} {l.nome}</Text>
                  </Pressable>
                ))}
              </View>
              <Bottone testo="➕ Aggiungi amico" colori={['#43A047', '#1B5E20']} onPress={aggiungiAmico} />
              {friends.length === 0 && (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Nessun amico ancora: aggiungi il primo qui sopra! 👥</Text>
              )}
              {friends.map((f) => (
                <View key={f.id} style={[styles.player, notteAttiva && styles.playerNotte]}>
                  <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                    {linguaDi(f.language).flag} {f.name} · parla {linguaDi(f.language).nome}
                  </Text>
                  <View style={styles.row}>
                    <Bottone testo="✉️ Invita in partita" colori={['#039BE5', '#01579B']} piccolo
                      onPress={() => invitaAmico(f)} />
                    <Bottone testo="⚔️ Sfida" colori={['#E53935', '#B71C1C']} piccolo
                      onPress={() => sfidaAmico(f)} />
                    <Bottone testo="Togli" colori={['#78909C', '#455A64']} piccolo
                      onPress={() => setFriends((prev) => prev.filter((x) => x.id !== f.id))} />
                  </View>
                </View>
              ))}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎁 Porta giocatori</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                Il tuo codice: {codiceReferral}
              </Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Inviti condivisi: {invitiCondivisi} · Giocatori portati: {giocatoriPortati.length} · Condivisioni: {condivisioniFatte}. Salvato su questo telefono. Nessun link finto: il codice si usa alla pubblicazione.
              </Text>
              <Bottone testo="📤 Condividi invito" colori={['#00897B', '#004D40']}
                onPress={() => condividiInvitoReferral()} />
              <TextInput style={[styles.input, notteAttiva && styles.inputNotte]}
                placeholder="Nome di chi è arrivato col tuo codice" value={nomePortato}
                onChangeText={setNomePortato} maxLength={40} />
              <Bottone testo="✅ È arrivato a giocare" colori={['#43A047', '#1B5E20']} piccolo
                onPress={segnaGiocatorePortato} />
              {giocatoriPortati.length > 0 && (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Portati da te: {giocatoriPortati.join(', ')}
                </Text>
              )}
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🏆 Premi anteprima</Text>
              {PREMI_REFERRAL.map((r) => (
                <Text key={r.giocatori} style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  {giocatoriPortati.length >= r.giocatori ? '✅' : '🔒'} {r.giocatori} {r.giocatori === 1 ? 'giocatore' : 'giocatori'} · {r.premio} · presto
                </Text>
              ))}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🔔 Notifiche{notificheNonLette ? ` (${notificheNonLette} nuove)` : ''}</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Centro notifiche su questo telefono: sfide degli amici e torneo settimanale.
                Le notifiche push vere, anche con app chiusa, arrivano con server e account.
              </Text>
              <Bottone testo="🏅 Avvisami del torneo settimanale" colori={['#00897B', '#004D40']} piccolo
                onPress={sfidaTorneoSettimanale} />
              {notifications.length === 0 && (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Nessuna notifica ancora. Sfida un amico qui sopra! ⚔️</Text>
              )}
              {notifications.map((n) => (
                <Pressable key={n.id} style={[styles.player, !n.read && styles.playerSelected]}
                  onPress={() => setNotifications((prev) =>
                    prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)))}>
                  <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>{n.read ? '' : '🔵 '}{n.title}</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{n.text}</Text>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    {new Date(n.time).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                    {n.read ? '' : ' · tocca per segnare letta'}
                  </Text>
                </Pressable>
              ))}
              {notifications.length > 0 && (
                <View style={styles.row}>
                  <Bottone testo="✅ Segna tutte lette" colori={['#43A047', '#1B5E20']} piccolo
                    onPress={() => setNotifications((prev) => prev.map((x) => ({ ...x, read: true })))} />
                  <Bottone testo="🗑️ Cancella notifiche" colori={['#78909C', '#455A64']} piccolo
                    onPress={() => setNotifications([])} />
                </View>
              )}
            </View>
          </View>
        )}

        {screen === 'video' && (
          <View style={[styles.card, notteAttiva && styles.cardNotte]}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎵 Video obbligo per TikTok</Text>
            <Text style={styles.obbligo}>Sempre a scelta tua ✅</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
              Registrare e postare il video è facoltativo: mai obbligatorio per giocare o pagare
              il pegno. Prima di registrare e prima di condividere ti chiediamo il consenso.
              Il video resta sul tuo telefono finché non decidi tu di condividerlo.
            </Text>
            {!!obbligo && <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Obbligo da filmare, solo se vuoi: {obbligo}</Text>}
            <View style={styles.videoFrame}>
              {cameraPerm && cameraPerm.granted ? (
                <CameraView ref={cameraRef} style={styles.videoCamera} facing={cameraFacing} mode="video" />
              ) : (
                <View style={[styles.videoCamera, styles.videoPlaceholder]}>
                  <Text style={styles.videoPlaceholderText}>
                    📷 Fotocamera spenta. Si accende solo se tocchi Registra e dai il consenso.
                  </Text>
                </View>
              )}
              <View style={styles.videoTopBar}>
                <Text style={styles.videoTopText}>🎲 Paga Pegno! · Chi perde paga 😂</Text>
              </View>
              <View style={styles.videoBottomBar}>
                <Text style={styles.videoBottomText}>
                  {obbligo || 'Video a scelta: filma l’obbligo solo se vuoi tu 🎵'}
                </Text>
              </View>
            </View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Cornice con nome app visibile qui in app mentre registri; nel testo pronto da
              postare c’è già il nome Paga Pegno! e gli hashtag.
            </Text>
            {!videoRecording ? (
              <Bottone testo="🔴 Registra video (a scelta mia)" colori={['#E53935', '#B71C1C']}
                onPress={registraVideoObbligo} />
            ) : (
              <Bottone testo="⏹️ STOP registrazione" colori={['#263238', '#000000']}
                onPress={fermaVideoObbligo} />
            )}
            <Bottone testo={cameraFacing === 'front' ? '🔄 Usa fotocamera dietro' : '🔄 Usa fotocamera davanti'}
              colori={['#607D8B', '#37474F']} piccolo
              onPress={() => setCameraFacing(cameraFacing === 'front' ? 'back' : 'front')} />
            {!!videoMsg && <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{videoMsg}</Text>}
            {!!videoUri && (
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>✅ Video salvato sul telefono. Postarlo resta a scelta tua.</Text>
            )}
            <Text style={styles.chatLabel}>Testo pronto da postare</Text>
            <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{testoVideoPronto}</Text>
            <Bottone testo="📤 Condividi / posta (solo se voglio)" colori={['#8E24AA', '#4A148C']}
              onPress={condividiVideoObbligo} />
            <Bottone testo="🎮 Gioca senza video" colori={['#43A047', '#1B5E20']} piccolo
              onPress={() => setScreen('giochi')} />
          </View>
        )}

{screen === 'classifica' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>🏆 Classifiche</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Punti: vittoria {PUNTI.vittoria} · obbligo fatto {PUNTI.obbligo} · bicchiere
              d’acqua {PUNTI.acquaBicchiere} · torneo vinto {PUNTI.torneo} · campione
              settimanale Lega +{PUNTI.torneoSettimanale} extra. Gli shot non danno
              mai punti.
            </Text>
            <View style={styles.row}>
              {([
                ['mondiale', '🌍 Globale'], ['amici', '👥 Amici'], ['lega', '📅 Settimanale'],
              ] as ['amici' | 'lega' | 'mondiale', string][]).map(([t, label]) => (
                <Pressable
                  key={t}
                  style={({ pressed }) => [
                    styles.tab,
                    classificaTab === t && styles.tabActive,
                    { transform: [{ scale: pressed ? 0.93 : 1 }] },
                  ]}
                  onPress={() => setClassificaTab(t)}
                >
                  <Text style={styles.tabText}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏆 Podio</Text>
              {[...players].sort((a,b)=>puntiStagione(b)-puntiStagione(a)).slice(0,3).map((p,i)=>(
                <Text key={p.id} style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {['🥇 Oro','🥈 Argento','🥉 Bronzo'][i]} · {p.name} · {puntiStagione(p)} punti · {['500 💎 + avatar speciale','250 💎','100 💎'][i]}
                </Text>))}
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>🎁 Prossimo premio: 1000 💎 + titolo Campione. Globale online: anteprima, nomi veri solo locali.</Text>
            </View>
            {classificaTab === 'amici' && (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>👥 Classifica amici</Text>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>I giocatori di questa serata, su questo telefono.</Text>
                <View style={styles.trofeoGrande}>
                  <Text style={styles.trofeoGrandeEmoji}>🏆👑🥃</Text>
                  <Text style={styles.trofeoGrandeTitolo}>Re degli shot</Text>
                  <Text style={styles.trofeoGrandeNome}>
                    {reShot ? reShot.name : 'Ancora nessuno'}
                  </Text>
                  <Text style={styles.trofeoGrandeSub}>
                    {reShot
                      ? `${reShot.shots} shot su ${MAX_SHOT}: corona in testa, bicchiere in pausa!`
                      : 'Il trono è vuoto: nessuno ha ancora bevuto uno shot.'}
                  </Text>
                  {!!reShot && (
                    <Text style={styles.trofeoGrandeAcqua}>
                      💧 Ora per {reShot.name}: acqua e pausa. Il trofeo è solo il titolo, niente altri shot in premio!
                    </Text>
                  )}
                  <Bottone testo="🎉 Annuncia il Re degli shot" colori={['#FF8F00', '#E65100']}
                    onPress={() => {
                      if (reShot) {
                        parla(`Re degli shot: ${reShot.name}, con ${reShot.shots} shot su ${MAX_SHOT}! Corona in testa, e ora acqua e pausa!`);
                        festa();
                      } else {
                        parla('Ancora nessun Re degli shot!');
                      }
                    }} />
                </View>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  {campioneAcqua
                    ? `💧 Campione d’acqua: ${campioneAcqua.name} con ${campioneAcqua.water} bicchieri!`
                    : '💧 Trofeo acqua ancora senza campione: bevete acqua!'}
                </Text>
                {[...players]
                  .sort((a, b) => puntiSerata(b) - puntiSerata(a) || b.wins - a.wins)
                  .map((p, i) => (
                    <View key={p.id} style={[styles.player, notteAttiva && styles.playerNotte]}>
                      <View style={styles.profileRow}>
                        {avatarDi(p, 54)}
                        <View style={styles.flex}>
                          <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                            {i === 0 ? '👑' : `${i + 1}.`} {p.name} · ⭐ {puntiSerata(p)} punti
                          </Text>
                          {!!p.bio && <Text style={styles.bioText}>“{p.bio}”</Text>}
                        </View>
                      </View>
                      <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                        🏅 Vittorie {p.wins} · 🎡 Obblighi fatti {p.obblighiFatti} · 💧 Acqua {p.water} · 🥃 Shot {p.shots}/{MAX_SHOT}
                      </Text>
                    </View>
                  ))}
                <Bottone testo="🎉 Annuncia il campione d’acqua" colori={['#039BE5', '#01579B']}
                  onPress={() => {
                    if (campioneAcqua) {
                      parla(`Campione d’acqua: ${campioneAcqua.name}, con ${campioneAcqua.water} bicchieri!`);
                      festa();
                    } else {
                      parla('Ancora nessun campione d’acqua!');
                    }
                  }} />
                <Bottone testo="Azzera conteggi serata (la Lega resta)" colori={['#607D8B', '#37474F']} piccolo
                  onPress={() => setPlayers(players.map((p) => ({ ...p, shots: 0, water: 0, wins: 0, obblighiFatti: 0 })))} />
              </View>
            )}

            {classificaTab === 'lega' && (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏅 Classifica Lega</Text>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Punti di stagione salvati su questo telefono: restano anche azzerando la
                  serata. Livelli: 🥉 Bronzo · 🥈 Argento (100) · 🥇 Oro (300) · 💎 Diamante (700).
                </Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  🏅 Torneo settimanale Lega ({formattaGiorno(settimanaStart)} →{' '}
                  {formattaGiorno(settimanaEnd)}): {campioneSettimana
                    ? `👑 campione ${campioneSettimana.championName}`
                    : `nessun campione ancora, finisce tra ${contoAllaRovescia(settimanaEnd - premiumNow)}`}
                </Text>
                <Bottone testo="🏅 Vai al Torneo settimanale Lega" colori={['#FF8F00', '#E65100']}
                  piccolo onPress={() => setScreen('torneo')} />
                {campioniPassati.length > 0 && (
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    👑 Campioni passati: {campioniPassati.slice(0, 5)
                      .map((c) => `${c.championName} (${formattaGiorno(c.weekStart)})`).join(' · ')}
                  </Text>
                )}
                {[...players]
                  .sort((a, b) => puntiStagione(b) - puntiStagione(a))
                  .map((p, i) => {
                    const punti = puntiStagione(p);
                    const { livello, prossimo, avanzamento, mancanti } = livelloLega(punti);
                    return (
                      <View key={p.id} style={[styles.player, notteAttiva && styles.playerNotte]}>
                        <View style={styles.profileRow}>
                          {avatarDi(p, 54)}
                          <View style={styles.flex}>
                            <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                              {i === 0 ? '👑' : `${i + 1}.`} {p.name} · ⭐ {punti} punti
                            </Text>
                            {!!p.bio && <Text style={styles.bioText}>“{p.bio}”</Text>}
                          </View>
                        </View>
                        <Text style={[styles.livelloBadge, { backgroundColor: livello.colore }]}>
                          {livello.emoji} Livello {livello.nome}
                        </Text>
                        <View style={styles.progressTrack}>
                          <View
                            style={[
                              styles.progressFill,
                              { width: `${Math.round(avanzamento * 100)}%`, backgroundColor: livello.colore },
                            ]}
                          />
                        </View>
                        <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                          {prossimo
                            ? `Ancora ${mancanti} punti per ${prossimo.emoji} ${prossimo.nome}`
                            : '💎 Livello massimo raggiunto!'}
                        </Text>
                        <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                          🏅 Vittorie {p.stagioneVittorie || 0} · 🎡 Obblighi {p.stagioneObblighi || 0} ·
                          💧 Acqua {p.stagioneAcqua || 0} · 🏆 Tornei vinti {p.stagioneTornei || 0}
                        </Text>
                      </View>
                    );
                  })}
                <Bottone testo="Nuova stagione (azzera la Lega)" colori={['#607D8B', '#37474F']} piccolo
                  onPress={() => Alert.alert(
                    'Nuova stagione?',
                    'I punti Lega di tutti tornano a zero. La classifica amici della serata non cambia.',
                    [
                      { text: 'Annulla', style: 'cancel' },
                      {
                        text: 'Sì, azzera',
                        style: 'destructive',
                        onPress: () => setPlayers(players.map((p) => ({
                          ...p,
                          stagioneVittorie: 0, stagioneObblighi: 0,
                          stagioneAcqua: 0, stagioneTornei: 0, stagionePuntiExtra: 0,
                        }))),
                      },
                    ],
                  )} />
              </View>
            )}

            {classificaTab === 'mondiale' && (
              <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🌍 Classifica globale · anteprima online</Text>
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  Questa schermata è pronta, ma la classifica mondiale non è ancora attiva:
                  si accende con l’account email e il server gratuito, così i punti arrivano
                  dai telefoni di tutti. Nessun nome finto: qui vedrai solo giocatori veri.
                </Text>
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Quando l’online sarà attivo, potrai scegliere se inviare il tuo punteggio
                  o restare privato. Gli shot non daranno mai punti, nemmeno nel mondo.
                </Text>
                {!!selected && (
                  <View style={[styles.player, notteAttiva && styles.playerNotte]}>
                    <View style={styles.profileRow}>
                      {avatarDi(selected, 54)}
                      <View style={styles.flex}>
                        <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                          ⭐ Il punteggio di {selected.name}, pronto da inviare
                        </Text>
                        {!!selected.bio && <Text style={styles.bioText}>“{selected.bio}”</Text>}
                      </View>
                    </View>
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                      Lega: {puntiStagione(selected)} punti ·{' '}
                      {livelloLega(puntiStagione(selected)).livello.emoji}{' '}
                      {livelloLega(puntiStagione(selected)).livello.nome}
                    </Text>
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                      Serata: {puntiSerata(selected)} punti · 🏅 {selected.wins} vittorie ·
                      🎡 {selected.obblighiFatti} obblighi · 💧 {selected.water} acqua
                    </Text>
                  </View>
                )}
                <Bottone testo="🌍 Mondiale: in arrivo con l’online" colori={['#78909C', '#455A64']}
                  onPress={() => Alert.alert(
                    'Classifica mondiale',
                    'Si attiva con account e server gratuito. I tuoi punti Lega sono pronti.',
                  )} />
              </View>
            )}
          </View>
        )}

        {screen === 'profilo' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>🪪 Profilo</Text>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              Il profilo da solo, con tutte le scelte del giocatore. Tutto si salva
              automaticamente su questo telefono.
            </Text>
            <View style={styles.row}>
              {players.map((pl) => (
                <Pressable key={pl.id}
                  style={[styles.tab, selectedId === pl.id && styles.tabActive]}
                  onPress={() => setSelectedId(pl.id)}>
                  <Text style={styles.tabText}>{pl.name}</Text>
                </Pressable>
              ))}
            </View>

            {!!selected && (
              <View>
                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <View style={{ alignItems: 'center' }}>
                    {avatarDi(selected, 118)}
                    <Text style={[styles.playerName, { fontSize: 30, marginTop: 8 }]}>
                      {selected.name || 'Giocatore'}
                    </Text>
                    {!!selected.bio && <Text style={styles.bioText}>“{selected.bio}”</Text>}
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                      {selected.city ? `🏙️ ${selected.city}` : '🏙️ Città non scelta'}
                      {selected.country ? ` · 🌍 ${selected.country}` : ' · 🌍 Paese non scelto'}
                    </Text>
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                      {linguaDi(selected.language).flag} {linguaDi(selected.language).nome}
                      {selected.family ? ` · ${selected.family}` : ''}
                      {selected.sex ? ` · ${etichettaSesso(selected.sex)}` : ''}
                    </Text>
                    <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                      {etaDaDataNascita(selected.birthDate) !== null
                        ? `🎂 ${etaDaDataNascita(selected.birthDate)} anni · data privata ${formattaDataNascita(selected.birthDate)}${selected.showBirthDate ? ' · età visibile agli altri per tua scelta' : ' · nascosta agli altri'}`
                        : '🎂 Data di nascita non messa (facoltativa e privata)'}
                    </Text>
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                      ⭐ Lega {puntiStagione(selected)} punti · {livelloLega(puntiStagione(selected)).livello.emoji}{' '}
                      {livelloLega(puntiStagione(selected)).livello.nome} · 🏅 Medaglie{' '}
                      {medaglieDi(selected).filter((m) => m.sbloccata).length}/{medaglieDi(selected).length}
                    </Text>
                  </View>
                </View>

                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📊 Statistiche e trofei</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🏅 Vittorie {selected.wins} · 🎡 Obblighi {selected.obblighiFatti} · 💧 Acqua {selected.water}</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🏆 Tornei {selected.stagioneTornei || 0} · ⭐ Lega {puntiStagione(selected)} · 🪙 Serata {puntiSerata(selected)}</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{medaglieDi(selected).filter((m)=>m.sbloccata).map((m)=>m.emoji+' '+m.nome).join(' · ') || '🏅 Nessun trofeo ancora: gioca!'}</Text>
                </View>
                {(() => {
                  const st = statDi(selected.id);
                  const maxRound = Math.max(1, ...st.ultimi7.map((g) => g.stat.roundVinti));
                  const percentuale = st.totale.roundGiocati
                    ? Math.round(st.totale.roundVinti / st.totale.roundGiocati * 100) : 0;
                  return (
                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📈 Statistiche personali</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    🏆 Round vinti {st.totale.roundVinti}/{st.totale.roundGiocati} ({percentuale}%) ·
                    🎮 Partite {st.totale.partiteVinte}/{st.totale.partite} vinte
                  </Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    ⭐ Punti nel tempo {st.totale.punti} · 🎡 Obblighi {st.totale.obblighi} ·
                    🌅 Sfide del giorno {st.totale.sfide} · 📅 Giorni giocati {st.giorniGiocati}
                  </Text>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    Record: {st.migliorRound} round vinti in un giorno{st.migliorGiorno ? ` (${st.migliorGiorno})` : ''} ·
                    serie sfide record {dailyDone[selected.id]?.bestStreak || dailyDone[selected.id]?.streak || 0} giorni.
                    Mai punti per bere.
                  </Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>Ultimi 7 giorni · round vinti</Text>
                  {st.ultimi7.map((g) => (
                    <View key={g.giorno}>
                      <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                        {g.giorno.slice(5)} · 🏆 {g.stat.roundVinti} · 🎮 {g.stat.partite} · ⭐ {g.stat.punti}
                      </Text>
                      <View style={[styles.progressTrack, { alignSelf: 'stretch' }]}>
                        <View style={[styles.progressFill, {
                          width: `${Math.round(g.stat.roundVinti / maxRound * 100)}%`,
                          backgroundColor: '#43A047',
                        }]} />
                      </View>
                    </View>
                  ))}
                </View>
                  );
                })()}
                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📸 Foto, nome e bio</Text>
                  <View style={styles.row}>
                    <Bottone testo="📷 Scegli foto profilo" colori={['#039BE5', '#01579B']} piccolo
                      onPress={() => scegliFotoProfilo(selected)} />
                    {!!selected.photo && (
                      <Bottone testo="Togli foto" colori={['#78909C', '#455A64']} piccolo
                        onPress={() => aggiorna(selected.id, { photo: '' })} />
                    )}
                  </View>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Oppure avatar emoji e colore:</Text>
                  <View style={styles.row}>
                    {AVATAR_EMOJI.map((e) => (
                      <Pressable key={e}
                        style={[styles.avatarPick, selected.avatarEmoji === e && styles.avatarPickActive]}
                        onPress={() => aggiorna(selected.id, { avatarEmoji: e })}>
                        <Text style={styles.avatarPickText}>{e}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <View style={styles.row}>
                    {AVATAR_COLORI.map((c) => (
                      <Pressable key={c}
                        style={[styles.colorPick, { backgroundColor: c },
                          selected.avatarColor === c && styles.colorPickActive]}
                        onPress={() => aggiorna(selected.id, { avatarColor: c })} />
                    ))}
                  </View>
                  <Text style={styles.chatLabel}>Nome</Text>
                  <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} placeholder="Nome del giocatore"
                    value={selected.name} maxLength={40}
                    onChangeText={(t) => aggiorna(selected.id, { name: t.slice(0, 40) })} />
                  <Text style={styles.chatLabel}>Bio breve</Text>
                  <TextInput style={[styles.input, notteAttiva && styles.inputNotte]}
                    placeholder="Bio breve (es. Re della serata)"
                    value={selected.bio} maxLength={BIO_MAX}
                    onChangeText={(t) => aggiorna(selected.id, { bio: t.slice(0, BIO_MAX) })} />
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    Foto e bio: solo su questo telefono.
                  </Text>
                </View>

                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏙️ Città e paese</Text>
                  <Text style={styles.chatLabel}>Città</Text>
                  <View style={styles.row}>
                    {CITTA_SUGGERITE.map((c) => (
                      <Pressable key={c}
                        style={[styles.langChip, selected.city === c && styles.langChipActive]}
                        onPress={() => scegliCitta(selected, c)}>
                        <Text style={styles.langChipText}>🏙️ {c}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} placeholder="Oppure scrivi la tua città"
                    value={selected.city} maxLength={40}
                    onChangeText={(t) => aggiorna(selected.id, { city: t.slice(0, 40) })} />
                  <Text style={styles.chatLabel}>Paese</Text>
                  <View style={styles.row}>
                    {PAESI_SUGGERITI.map((paese) => (
                      <Pressable key={paese}
                        style={[styles.langChip, selected.country === paese && styles.langChipActive]}
                        onPress={() => aggiorna(selected.id, { country: paese })}>
                        <Text style={styles.langChipText}>{paese}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} placeholder="Oppure scrivi il tuo paese"
                    value={selected.country} maxLength={50}
                    onChangeText={(t) => aggiorna(selected.id, { country: t.slice(0, 50) })} />
                </View>

                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🪪 Sesso e data di nascita</Text>
                  <Text style={styles.chatLabel}>Sesso (facoltativo)</Text>
                  <View style={styles.row}>
                    {SESSI.map((x) => (
                      <Pressable key={x.id || 'vuoto'}
                        style={[styles.langChip, selected.sex === x.id && styles.langChipActive]}
                        onPress={() => aggiorna(selected.id, { sex: x.id })}>
                        <Text style={styles.langChipText}>{x.label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.chatLabel}>🎂 Data di nascita (facoltativa e privata)</Text>
                  <View style={styles.row}>
                    <TextInput style={[styles.input, styles.flex]} placeholder="Giorno"
                      value={birthDay} maxLength={2} keyboardType="number-pad"
                      onChangeText={(t) => setBirthDay(t.replace(/[^0-9]/g, ''))} />
                    <TextInput style={[styles.input, styles.flex]} placeholder="Mese"
                      value={birthMonth} maxLength={2} keyboardType="number-pad"
                      onChangeText={(t) => setBirthMonth(t.replace(/[^0-9]/g, ''))} />
                    <TextInput style={[styles.input, styles.flex]} placeholder="Anno"
                      value={birthYear} maxLength={4} keyboardType="number-pad"
                      onChangeText={(t) => setBirthYear(t.replace(/[^0-9]/g, ''))} />
                  </View>
                  <Bottone testo="🎂 Salva data di nascita" colori={['#8E24AA', '#4A148C']}
                    onPress={salvaDataNascita} />
                  {!!selected.birthDate && (
                    <Bottone testo="Togli data di nascita" colori={['#78909C', '#455A64']} piccolo
                      onPress={() => {
                        aggiorna(selected.id, { birthDate: '', showBirthDate: false });
                        setBirthDay(''); setBirthMonth(''); setBirthYear('');
                      }} />
                  )}
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    {etaDaDataNascita(selected.birthDate) !== null
                      ? `Età calcolata: ${etaDaDataNascita(selected.birthDate)} anni${(etaDaDataNascita(selected.birthDate) || 0) >= 18 ? ' · ✅ maggiorenne' : ' · 🧸 sotto i 18 anni: modalità alcol spenta'}`
                      : 'Nessuna data salvata: puoi lasciarla vuota.'}
                  </Text>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.text, styles.flex]}>
                      Mostra età e data agli altri (solo se vuoi tu)
                    </Text>
                    <Switch value={selected.showBirthDate && !!selected.birthDate}
                      disabled={!selected.birthDate}
                      onValueChange={(v) => aggiorna(selected.id, { showBirthDate: v })} />
                  </View>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    🔒 La data di nascita resta privata su questo telefono e non si mostra
                    agli altri senza la tua scelta. Se la data dice sotto i 18 anni, la
                    modalità con alcol non si accende.
                  </Text>
                </View>

                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🌍 Lingua e famiglia</Text>
                  <Text style={styles.chatLabel}>Lingua per le partite online</Text>
                  <View style={styles.row}>
                    {LINGUE.map((l) => (
                      <Pressable key={l.code}
                        style={[styles.langChip, selected.language === l.code && styles.langChipActive]}
                        onPress={() => {
                          aggiorna(selected.id, { language: l.code });
                          setAppLanguage(l.code);
                        }}>
                        <Text style={styles.langChipText}>{l.flag} {l.nome}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.chatLabel}>Famiglia</Text>
                  <View style={styles.row}>
                    {FAMIGLIE_SUGGERITE.map((f) => (
                      <Pressable key={f}
                        style={[styles.langChip, selected.family === f && styles.langChipActive]}
                        onPress={() => scegliFamiglia(selected, f)}>
                        <Text style={styles.langChipText}>{f}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput style={[styles.input, notteAttiva && styles.inputNotte]} placeholder="Oppure scrivi il nome della tua famiglia"
                    value={selected.family} maxLength={40}
                    onChangeText={(t) => aggiorna(selected.id, { family: t.slice(0, 40) })} />
                </View>

                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🍹 Scelte di gioco</Text>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{selected.drinks ? '🍹 Beve' : '💧 Non vuole bere'}</Text>
                    <Switch value={selected.drinks}
                      onValueChange={(v) => aggiorna(selected.id, { drinks: v })} />
                  </View>
                  <TextInput style={[styles.input, notteAttiva && styles.inputNotte]}
                    placeholder="Allergie (es. noci, lattosio) — vuoto se nessuna"
                    value={selected.allergies}
                    onChangeText={(t) => aggiorna(selected.id, { allergies: t })} />
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    La scelta di non bere e le allergie si rispettano sempre.
                  </Text>
                </View>

                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏅 Medaglie e statistiche</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    ⭐ Serata {puntiSerata(selected)} punti · 🏅 Lega {puntiStagione(selected)} punti ·{' '}
                    {livelloLega(puntiStagione(selected)).livello.emoji}{' '}
                    {livelloLega(puntiStagione(selected)).livello.nome}
                  </Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    🏅 Vittorie {selected.wins} · 🎡 Obblighi fatti {selected.obblighiFatti} ·{' '}
                    💧 Acqua {selected.water} · 🥃 Shot {selected.shots}/{MAX_SHOT}
                  </Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    Stagione: 🏅 {selected.stagioneVittorie || 0} vittorie · 🎡{' '}
                    {selected.stagioneObblighi || 0} obblighi · 💧 {selected.stagioneAcqua || 0} acqua ·{' '}
                    🏆 {selected.stagioneTornei || 0} tornei
                    {dailyDone[selected.id]?.streak ? ` · 🌅 Serie ${dailyDone[selected.id].streak} giorni` : ''}
                  </Text>
                  <View style={styles.row}>
                    {medaglieDi(selected).map((m) => (
                      <View key={m.nome}
                        style={[styles.langChip, m.sbloccata && styles.langChipActive]}>
                        <Text style={styles.langChipText}>
                          {m.sbloccata ? m.emoji : '🔒'} {m.nome} {m.valore}/{m.soglia}
                        </Text>
                      </View>
                    ))}
                  </View>
                  <Bottone testo="🏅 Apri Medaglie profilo" colori={['#F9A825', '#F57F17']} piccolo
                    onPress={() => setScreen('medaglie')} />
                </View>

                <View style={[styles.card, notteAttiva && styles.cardNotte]}>
                  <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎲 Dadi e sfondi scelti</Text>
                  <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                    Dado scelto: {stileDado.emoji} {stileDado.nome} · Sfondo scelto:{' '}
                    {sfondoApp.emoji} {sfondoApp.nome}
                  </Text>
                  <Text style={styles.chatLabel}>🎲 Dadi personalizzati</Text>
                  <View style={styles.row}>
                    {STILI_DADI.map((stile) => {
                      const sbloccato = !!stile.gratis || stiliSbloccati
                        || (dadoTemporaneoAttivo && wheelReward.tempDiceId === stile.id);
                      return (
                        <Pressable key={stile.id}
                          style={[styles.langChip, stileDado.id === stile.id && styles.langChipActive]}
                          onPress={() => scegliStileDado(stile)}>
                          <Text style={styles.langChipText}>
                            {sbloccato ? stile.emoji : '🔒'} {stile.nome}
                            {stileDado.id === stile.id ? ' ✅' : ''}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={styles.chatLabel}>🌈 Sfondi molto belli</Text>
                  <View style={styles.row}>
                    {SFONDI_APP.map((sfondo) => {
                      const sbloccato = !!sfondo.gratis || stiliSbloccati
                        || (sfondoTemporaneoAttivo && wheelReward.tempBgId === sfondo.id);
                      return (
                        <Pressable key={sfondo.id}
                          style={[styles.langChip, sfondoApp.id === sfondo.id && styles.langChipActive]}
                          onPress={() => scegliSfondo(sfondo)}>
                          <Text style={styles.langChipText}>
                            {sbloccato ? sfondo.emoji : '🔒'} {sfondo.nome}
                            {sfondoApp.id === sfondo.id ? ' ✅' : ''}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                    Dadi e sfondo sono la scelta di tutta l’app su questo telefono:
                    gli speciali si sbloccano da campione settimanale o con Premium.
                  </Text>
                  <Bottone testo="👤 Account" colori={['#00897B', '#004D40']} piccolo
                    onPress={() => setScreen('account')} />
                </View>
              </View>
            )}
          </View>
        )}

        {screen === 'account' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>👤 Account e registrazione</Text>
            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>Registrati per giocare online</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                Con l’account ritrovi amici, Lega e classifica mondiale su ogni telefono,
                e online giochi con persone che parlano la tua lingua.
              </Text>
              <Bottone
                testo={`f  Continua con Facebook${account.provider === 'facebook' ? ' ✓' : ''}`}
                colori={['#1877F2', '#0D47A1']}
                onPress={() => scegliProviderAccount('facebook')}
              />
              <Bottone
                testo={`📸 Continua con Instagram${account.provider === 'instagram' ? ' ✓' : ''}`}
                colori={['#D81B60', '#6A1B9A']}
                onPress={() => scegliProviderAccount('instagram')}
              />
              <Bottone
                testo={`🎵 Continua con TikTok${account.provider === 'tiktok' ? ' ✓' : ''}`}
                colori={['#111111', '#37474F']}
                onPress={() => scegliProviderAccount('tiktok')}
              />
              <Bottone
                testo={`✉️ Continua con email${account.provider === 'email' ? ' ✓' : ''}`}
                colori={['#00897B', '#004D40']}
                onPress={() => scegliProviderAccount('email')}
              />
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Onesto: il login vero con Facebook, Instagram e TikTok si collega alla pubblicazione
                con le app sviluppatore Meta e TikTok e il server gratuito. Ora non ti chiediamo
                nessuna password, non fingiamo nessun accesso e nessun dato viene inviato.
                Quando sarà collegato, solo con il tuo permesso potremo importare nome e
                foto profilo da Facebook, Instagram o TikTok. L’email vera servirà per recuperare
                l’account e sincronizzare Lega e Mondiale.
              </Text>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>Il tuo profilo pronto</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>✉️ Email{account.provider === 'email' ? '' : ' (facoltativa per ora)'}</Text>
              <TextInput
                style={[styles.input, notteAttiva && styles.inputNotte]}
                value={account.email}
                onChangeText={(t) => setAccount((a) => ({ ...a, email: t }))}
                placeholder="nome@esempio.it"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>😀 Nome in partita</Text>
              <TextInput
                style={[styles.input, notteAttiva && styles.inputNotte]}
                value={account.name}
                onChangeText={(t) => setAccount((a) => ({ ...a, name: t.slice(0, 40) }))}
                placeholder="Come ti vedono gli amici"
              />
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>💬 Bio breve (max {BIO_MAX} caratteri)</Text>
              <TextInput
                style={[styles.input, notteAttiva && styles.inputNotte]}
                value={account.bio}
                onChangeText={(t) => setAccount((a) => ({ ...a, bio: t.slice(0, BIO_MAX) }))}
                placeholder="Es. Re della ruota, campione d’acqua 💧"
              />
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🌍 La tua lingua per le partite online</Text>
              <View style={styles.row}>
                {LINGUE.map((l) => (
                  <Pressable
                    key={l.code}
                    style={[styles.avatarPick, account.language === l.code && styles.avatarPickActive]}
                    onPress={() => setAccount((a) => ({ ...a, language: l.code }))}
                  >
                    <Text style={[styles.text, notteAttiva && styles.testoNotte]}>{l.flag} {l.nome}</Text>
                  </Pressable>
                ))}
              </View>
              <Bottone testo="✅ Salva profilo pronto" colori={['#43A047', '#1B5E20']} onPress={salvaProfiloAccount} />
              {account.savedAt ? (
                <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                  Profilo salvato il {formattaData(account.savedAt)} · metodo scelto:{' '}
                  {account.provider === 'facebook' ? 'Facebook'
                    : account.provider === 'instagram' ? 'Instagram'
                    : account.provider === 'tiktok' ? 'TikTok' : 'email'} ·{' '}
                  {linguaDi(account.language).flag} {linguaDi(account.language).nome}.
                  Nome, bio e lingua sono già applicati al primo giocatore.
                </Text>
              ) : null}
              {accountMsg ? <Text style={styles.freno}>{accountMsg}</Text> : null}
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Foto profilo: per ora la scegli dalla galleria nella scheda Casa, sul primo
                giocatore. Con Facebook/Instagram/TikTok collegati, la foto si potrà importare
                da lì, sempre solo con il tuo permesso.
              </Text>
            </View>
          </View>
        )}

        {screen === 'personalizza' && (
          <View>
            {/* Personalizza come nella foto: barra punti, schede
                Dadi/Sfondi, carte collezionabili con livello,
                progresso, IN USO e Migliora con punti veri. */}
            <View style={styles.personalizzaTop}>
              <View style={styles.gamePill}>
                <Text style={styles.gamePillEmoji}>💎</Text>
                <Text style={styles.gamePillText}>{puntiLegaHome.toLocaleString('it-IT')}</Text>
              </View>
              <View style={styles.gamePill}>
                <Text style={styles.gamePillEmoji}>🪙</Text>
                <Text style={styles.gamePillText}>{saldoPuntiCarte.toLocaleString('it-IT')}</Text>
              </View>
            </View>
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              🪙 Punti spendibili di {selected ? selected.name : 'giocatore'}: punti Lega +
              punti serata ({puntiGuadagnatiCarte.toLocaleString('it-IT')}) meno quelli già
              spesi per Migliora ({puntiSpesiCarte.toLocaleString('it-IT')}). Mai punti per bere alcol.
            </Text>

            <View style={styles.personalizzaTabs}>
              <View style={[styles.personalizzaTab, styles.personalizzaTabGhost]}>
                <Text style={styles.personalizzaTabGhostText}>La tua{'\n'}Collezione</Text>
              </View>
              <Pressable
                style={[styles.personalizzaTab, personalizzaTab === 'dadi' && styles.personalizzaTabActive]}
                onPress={() => setPersonalizzaTab('dadi')}
                accessibilityLabel="Scheda Dadi" accessibilityRole="button">
                <Text style={[styles.personalizzaTabText, personalizzaTab === 'dadi' && styles.personalizzaTabTextActive]}>
                  🎲 Dadi
                </Text>
                <View style={styles.personalizzaBadge}>
                  <Text style={styles.personalizzaBadgeText}>
                    {STILI_DADI.filter((d) => d.gratis || stiliSbloccati
                      || (dadoTemporaneoAttivo && wheelReward.tempDiceId === d.id)).length}/{STILI_DADI.length}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                style={[styles.personalizzaTab, personalizzaTab === 'sfondi' && styles.personalizzaTabActive]}
                onPress={() => setPersonalizzaTab('sfondi')}
                accessibilityLabel="Scheda Sfondi" accessibilityRole="button">
                <Text style={[styles.personalizzaTabText, personalizzaTab === 'sfondi' && styles.personalizzaTabTextActive]}>
                  🌈 Sfondi
                </Text>
                <View style={styles.personalizzaBadge}>
                  <Text style={styles.personalizzaBadgeText}>
                    {SFONDI_APP.filter((d) => d.gratis || stiliSbloccati
                      || (sfondoTemporaneoAttivo && wheelReward.tempBgId === d.id)).length}/{SFONDI_APP.length}
                  </Text>
                </View>
              </Pressable>
            </View>

            <View style={styles.personalizzaInUso}>
              <Text style={styles.personalizzaInUsoText}>
                ✅ IN USO: 🎲 {stileDado.nome} liv. {livelloDadoInUso} · 🌈 {sfondoApp.nome} liv. {livelloSfondoInUso}
              </Text>
            </View>

            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>
              {personalizzaTab === 'dadi' ? '🎲 I tuoi Dadi' : '🌈 I tuoi Sfondi'}
            </Text>

            <View style={styles.carteGrid}>
              {(personalizzaTab === 'dadi' ? STILI_DADI : SFONDI_APP).map((item: any, indice: number) => {
                const isDado = personalizzaTab === 'dadi';
                const chiave = `${isDado ? 'dado' : 'sfondo'}:${item.id}`;
                const livello = livelloCarta(chiave);
                const inUso = isDado ? stileDado.id === item.id : sfondoApp.id === item.id;
                const sbloccata = !!item.gratis || stiliSbloccati
                  || (isDado
                    ? dadoTemporaneoAttivo && wheelReward.tempDiceId === item.id
                    : sfondoTemporaneoAttivo && wheelReward.tempBgId === item.id);
                const costo = livello < LIVELLO_CARTA_MAX ? COSTI_MIGLIORA_CARTA[livello - 1] : 0;
                const stats: [string, number][] = isDado
                  ? [['Fortuna', 2 + ((indice + livello) % 4)], ['Stile', 2 + ((indice * 2 + livello) % 4)], ['Luce', 1 + ((indice + livello * 2) % 5)]]
                  : [['Colore', 2 + ((indice + livello) % 4)], ['Festa', 2 + ((indice * 2 + livello) % 4)], ['Luce', 1 + ((indice + livello * 2) % 5)]];
                const coloreCarta = isDado ? item.bordo : item.header;
                return (
                  <View key={chiave} style={[
                    styles.cartaCollezione,
                    { borderColor: inUso ? '#FFEB3B' : coloreCarta },
                    inUso && styles.cartaInUso,
                    !sbloccata && styles.cartaBloccata,
                  ]}>
                    {inUso && (
                      <View style={styles.cartaInUsoRibbon}>
                        <Text style={styles.cartaInUsoRibbonText}>IN USO</Text>
                      </View>
                    )}
                    <View style={[styles.cartaCollezioneTag, { backgroundColor: coloreCarta }]}>
                      <Text style={styles.cartaCollezioneTagText}>{collezioneCarta(indice)}</Text>
                    </View>
                    <Text style={styles.cartaNome}>{item.nome}</Text>
                    <Text style={styles.cartaRarita}>
                      {item.gratis ? 'Gratis' : sbloccata ? raritaCarta(indice) : `🔒 ${raritaCarta(indice)} · Premium`}
                    </Text>
                    {isDado ? (
                      <View style={styles.cartaAnteprimaDado}>
                        <DadoVettoriale valore={6} stile={item} size={104} livello={livello} animato={inUso} ritardo={indice * 70} />
                        <Text style={styles.cartaAnteprimaEmoji}>{sbloccata ? item.emoji : '🔒'}</Text>
                      </View>
                    ) : (
                      <View style={[styles.cartaAnteprimaSfondo, { backgroundColor: item.root, borderColor: item.headerBordo }]}>
                        <View style={[styles.cartaAnteprimaSfondoHeader, { backgroundColor: item.header }]} />
                        <Text style={styles.cartaAnteprimaSfondoEmoji}>{sbloccata ? item.emoji : '🔒'}</Text>
                        <Text style={styles.cartaAnteprimaDecorazione}>{item.decorazione}</Text>
                      </View>
                    )}
                    {stats.map(([nomeStat, valore]) => (
                      <View key={nomeStat} style={styles.cartaStatRow}>
                        <Text style={styles.cartaStatNome}>{nomeStat}</Text>
                        <View style={styles.cartaStatBarre}>
                          {[1, 2, 3, 4, 5].map((n) => (
                            <View key={n} style={[
                              styles.cartaStatBarra,
                              n <= Math.min(5, valore) && styles.cartaStatBarraPiena,
                            ]} />
                          ))}
                        </View>
                      </View>
                    ))}
                    <View style={styles.cartaLivelloRow}>
                      <View style={styles.cartaLivelloBadge}>
                        <Text style={styles.cartaLivelloBadgeText}>{livello}</Text>
                      </View>
                      <View style={styles.cartaProgressoTrack}>
                        <View style={[styles.cartaProgressoFill, {
                          width: `${(livello / LIVELLO_CARTA_MAX) * 100}%`,
                        }]} />
                      </View>
                      <Text style={styles.cartaProgressoText}>{livello}/{LIVELLO_CARTA_MAX}</Text>
                    </View>
                    <Pressable
                      disabled={inUso}
                      style={[styles.cartaUsaBtn, inUso && styles.cartaUsaBtnInUso]}
                      onPress={() => (isDado ? scegliStileDado(item) : scegliSfondo(item))}
                      accessibilityLabel={inUso ? `${item.nome} in uso` : `Usa ${item.nome}`}
                      accessibilityRole="button">
                      <Text style={styles.cartaUsaText}>
                        {inUso ? '✅ IN USO' : sbloccata ? '▶️ Usa' : '🔒 Sblocca'}
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.cartaMiglioraBtn,
                        (livello >= LIVELLO_CARTA_MAX || saldoPuntiCarte < costo) && styles.cartaMiglioraBtnSpento]}
                      onPress={() => miglioraCarta(chiave, item.nome, sbloccata)}
                      accessibilityLabel={`Migliora ${item.nome}`}
                      accessibilityRole="button">
                      <Text style={styles.cartaMiglioraText}>
                        {livello >= LIVELLO_CARTA_MAX
                          ? '⭐ Livello MAX'
                          : `⬆️ Migliora\n${costo.toLocaleString('it-IT')} 🪙`}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>Come si sblocca</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                Il primo dado e il primo sfondo sono gratis. Gli speciali si sbloccano
                vincendo il Torneo settimanale Lega (restano tuoi su questo telefono),
                con Premium attivo (prova 3 giorni o mese vinto), oppure per 24 ore
                con la Ruota premi. Tocca Usa e dado/sfondo cambiano subito in tutta l’app;
                Migliora alza il livello della carta e si vede in partita e in alto.
              </Text>
              <Bottone testo="👤 Vai al Profilo" colori={['#00897B', '#004D40']} piccolo
                onPress={() => setScreen('profilo')} />
              <Bottone testo="🏪 Negozio Premium" colori={['#8E24AA', '#4A148C']} piccolo
                onPress={() => setScreen('premium')} />
            </View>
          </View>
        )}

        {screen === 'premium' && (
          <View>
            <Text style={[styles.sectionTitle, notteAttiva && styles.titoloNotte]}>💎 Paga Pegno! Premium</Text>
            <View style={styles.premiumHero}>
              <Text style={styles.premiumEmoji}>💎🎡👑</Text>
              <Text style={styles.premiumPrice}>3 giorni gratis</Text>
              <Text style={styles.premiumSub}>
                Poi 2,99 €/mese. Disdici quando vuoi da Google Play. Niente pubblicità,
                obblighi speciali, avatar e trofei esclusivi, statistiche Lega complete.
                🏆 Chi vince il Torneo settimanale Lega riceve 1 mese Premium gratis!
              </Text>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🆓 Gratis</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>✅ Tutti i giochi e gli obblighi normali</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>✅ Classifiche Amici e Lega</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>📺 Pubblicità tra una partita e l’altra</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Ora la pubblicità non è vera: in app vedi solo un segnaposto. La pubblicità
                vera arriva solo con la pubblicazione su Google Play.
              </Text>
            </View>

            <View style={[styles.card, styles.premiumCard]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>💎 Premium — 3 giorni gratis, poi 2,99 €/mese</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🎁 Prova gratuita di 3 giorni</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🚫📺 Niente pubblicità, mai</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>⭐ Obblighi speciali esclusivi</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>👑 Avatar e trofei esclusivi</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>📊 Statistiche Lega complete</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🎲 Dadi personalizzati e 🌈 sfondi molto belli</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>🏆 Campione settimanale Lega: 1 mese Premium gratis</Text>
              <Pressable disabled style={[styles.btn, styles.btnDisabled]}>
                <Text style={styles.btnText}>💎 Abbonamento su Google Play</Text>
              </Pressable>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Il bottone è disattivato: l’abbonamento vero si attiva con Google Play, quando
                l’app sarà pubblicata, dopo la prova gratuita di 3 giorni. Nessun pagamento
                vero adesso, nessuna carta richiesta per la prova qui sotto. Se ti abboni,
                potrai disdire quando vuoi da Google Play.
              </Text>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎁 Prova gratuita di 3 giorni</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                {premioCampioneAttivo
                  ? '👑💎 Mese Premium gratis del campione attivo: niente pubblicità!'
                  : provaAttiva
                    ? '💎 Prova Premium attiva: niente pubblicità!'
                    : provaScaduta
                      ? '🆓 Prova finita: sei nella versione gratis'
                      : '🆓 Versione gratis'}
              </Text>
              {premioCampioneAttivo && premiumRewardUntil ? (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  🏆 Trofeo grande: {giorniPremioRimasti === 1 ? 'resta 1 giorno' : `restano ${giorniPremioRimasti} giorni`} ·
                  mese gratis attivo fino al {formattaData(premiumRewardUntil)}.
                  Dadi personalizzati e sfondi belli sono sbloccati qui sotto.
                </Text>
              ) : null}
              {premiumTrialStart ? (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  📅 Inizio prova: {formattaData(premiumTrialStart)}
                </Text>
              ) : null}
              {provaAttiva && provaFine ? (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  ⏳ Prova: {giorniProvaRimasti === 1 ? 'resta 1 giorno' : `restano ${giorniProvaRimasti} giorni`} ·
                  scade il {formattaData(provaFine)}
                </Text>
              ) : null}
              {provaScaduta && provaFine ? (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  ⌛ Prova scaduta il {formattaData(provaFine)}: sei tornato alla versione
                  gratis, con spazio pubblicità. Per Premium: 2,99 €/mese su Google Play,
                  disdetta quando vuoi.
                </Text>
              ) : null}
              {!premiumTrialStart ? (
                <Bottone
                  testo="🎁 Inizia la prova gratuita di 3 giorni"
                  colori={['#8E24AA', '#4A148C']}
                  onPress={iniziaProvaPremium}
                />
              ) : provaAttiva ? (
                <Bottone
                  testo="Termina la prova (il mese del campione resta)"
                  colori={['#78909C', '#455A64']}
                  onPress={terminaProvaPremium}
                  piccolo
                />
              ) : (
                <Pressable disabled style={[styles.btn, styles.btnDisabled]}>
                  <Text style={styles.btnText}>🎁 Prova gratuita già usata</Text>
                </Pressable>
              )}
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                La prova è salvata su questo telefono con la sua data di inizio: non è un
                abbonamento, non costa niente e non chiede nessuna carta. Passati i 3 giorni
                torni automaticamente alla versione gratis. L’abbonamento vero, 2,99 €/mese
                dopo la prova, si farà su Google Play e potrai disdirlo quando vuoi da lì.
              </Text>
            </View>

            <View style={[styles.card, styles.premiumCard]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🏆 Trofeo grande del campione</Text>
              <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                Chi vince il Torneo settimanale Lega riceve 👑 corona, punti Lega extra
                e <Text style={{ fontWeight: '900' }}>1 mese Premium gratis</Text>:
                niente pubblicità, obblighi speciali, statistiche complete, più
                🎲 dadi personalizzati e 🌈 sfondi molto belli sbloccati.
              </Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                Ora il mese gratis è locale su questo telefono (30 giorni salvati
                nell’app, nessuna carta). Su Google Play sarà un mese Premium vero
                gratis per il campione. Mai premio in shot.
              </Text>
              <Bottone testo="🏅 Vai al Torneo settimanale Lega"
                colori={['#FF8F00', '#E65100']} piccolo onPress={() => setScreen('torneo')} />
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎲 Dadi personalizzati</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                {stiliSbloccati
                  ? 'Sbloccati: tocca uno stile e i dadi cambiano subito in partita.'
                  : '🔒 Stili speciali: campione o Premium. Classico gratis.'}
              </Text>
              <View style={styles.row}>
                {STILI_DADI.map((stile) => {
                  const sbloccato = !!stile.gratis || stiliSbloccati;
                  return (
                    <Pressable key={stile.id}
                      style={[styles.stilePick, stileDado.id === stile.id && styles.stilePickActive,
                        !sbloccato && styles.stilePickLocked]}
                      onPress={() => scegliStileDado(stile)}>
                      <DadoVettoriale valore={6} stile={stile} size={72} livello={3} />
                      <Text style={styles.stilePickText}>
                        {sbloccato ? stile.emoji : '🔒'} {stile.nome}
                        {stileDado.id === stile.id ? ' ✅' : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🌈 Sfondi molto belli</Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                {stiliSbloccati
                  ? 'Sbloccati: tocca uno sfondo e tutta l’app cambia colore subito.'
                  : '🔒 Sfondi speciali: campione o Premium. Crema party gratis.'}
              </Text>
              <View style={styles.row}>
                {SFONDI_APP.map((sfondo) => {
                  const sbloccato = !!sfondo.gratis || stiliSbloccati;
                  return (
                    <Pressable key={sfondo.id}
                      style={[styles.stilePick, sfondoApp.id === sfondo.id && styles.stilePickActive,
                        !sbloccato && styles.stilePickLocked]}
                      onPress={() => scegliSfondo(sfondo)}>
                      <View style={[styles.sfondoPreview, { backgroundColor: sfondo.root }]}>
                        <View style={[styles.sfondoPreviewHeader, { backgroundColor: sfondo.header }]} />
                        <Text style={styles.sfondoPreviewEmoji}>{sfondo.emoji}</Text>
                      </View>
                      <Text style={styles.stilePickText}>
                        {sbloccato ? sfondo.emoji : '🔒'} {sfondo.nome}
                        {sfondoApp.id === sfondo.id ? ' ✅' : ''}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>⭐ Obblighi speciali</Text>
              {premiumAttivo ? (
                OBBLIGHI_SPECIALI.map((o) => (
                  <Text key={o} style={[styles.text, notteAttiva && styles.testoNotte]}>{o}</Text>
                ))
              ) : (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                  🔒 {OBBLIGHI_SPECIALI.length} obblighi speciali chiusi: si aprono con
                  Premium, oppure inizia la prova gratuita di 3 giorni, o vinci il mese gratis del campione.
                </Text>
              )}
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>👑 Avatar e trofei esclusivi</Text>
              <Text style={premiumAttivo ? styles.premiumIcons : styles.premiumIconsLocked}>
                🦁 🐺 🦊 🐼 👑 🏆 💎 🌟
              </Text>
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
                {premiumAttivo
                  ? 'Prova Premium: questi avatar e trofei sono esclusivi Premium.'
                  : '🔒 Avatar e trofei Premium: prova gratis o mese del campione.'}
              </Text>
            </View>

            <View style={[styles.card, notteAttiva && styles.cardNotte]}>
              <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>📊 Statistiche Lega complete</Text>
              {premiumAttivo ? (
                [...players]
                  .sort((a, b) => puntiStagione(b) - puntiStagione(a))
                  .map((p) => (
                    <View key={p.id} style={[styles.player, notteAttiva && styles.playerNotte]}>
                      <Text style={[styles.playerName, notteAttiva && styles.testoNotte]}>
                        {p.name} · ⭐ {puntiStagione(p)} punti Lega ·{' '}
                        {livelloLega(puntiStagione(p)).livello.emoji}{' '}
                        {livelloLega(puntiStagione(p)).livello.nome}
                      </Text>
                      <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                        Stagione: 🏅 {p.stagioneVittorie || 0} vittorie · 🎡 {p.stagioneObblighi || 0}{' '}
                        obblighi · 💧 {p.stagioneAcqua || 0} acqua · 🏆 {p.stagioneTornei || 0} tornei
                      </Text>
                      <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
                        Serata: ⭐ {puntiSerata(p)} punti · 🏅 {p.wins} vittorie · 🎡{' '}
                        {p.obblighiFatti} obblighi · 💧 {p.water} acqua · 🥃 {p.shots}/{MAX_SHOT} shot
                      </Text>
                    </View>
                  ))
              ) : (
                <Text style={[styles.text, notteAttiva && styles.testoNotte]}>
🔒 Con Premium: statistiche complete di ogni giocatore.
                </Text>
              )}
            </View>
          </View>
        )}

        <Text style={styles.footer}>
          Paga Pegno! · Un telefono a turno 🎲
        </Text>
      </ScrollView>

      {/* Niente menu basso (0.3.1): navigazione unica Home + Indietro + ingranaggio. */}
      <Coriandoli burst={burst} />

      {/* Emoji grandi che volano sullo schermo */}
      <View pointerEvents="none" style={styles.flyingLayer}>
        {flyingEmoji.map((f) => (
          <Animated.Text
            key={f.id}
            style={[
              styles.flyingEmoji,
              {
                left: f.x,
                opacity: f.anim.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 1, 0] }),
                transform: [
                  { translateY: f.anim.interpolate({ inputRange: [0, 1], outputRange: [0, -520] }) },
                  { scale: f.anim.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.6, 1.5, 1.1] }) },
                  { rotate: f.anim.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '14deg'] }) },
                ],
              },
            ]}
          >
            {f.emoji}
          </Animated.Text>
        ))}
      </View>

      {/* Tutorial breve: circa 30 secondi, saltabile, rivedibile */}
      {showTutorial && (
        <View style={[styles.tutorialPanel, notteAttiva && styles.chatPanelNotte]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>🎓 Tutorial · {tutorialStep + 1}/{PASSI_TUTORIAL.length}</Text>
            <Pressable style={styles.chatClose} onPress={chiudiTutorial}>
              <Text style={styles.chatCloseText}>⏭️ Salta</Text>
            </Pressable>
          </View>
          <Text style={styles.tutorialEmoji}>{PASSI_TUTORIAL[tutorialStep].emoji}</Text>
          <Text style={[styles.tutorialTitolo, notteAttiva && styles.testoNotte]}>
            {PASSI_TUTORIAL[tutorialStep].titolo}
          </Text>
          <Text style={[styles.tutorialTesto, notteAttiva && styles.testoNotte]}>
            {PASSI_TUTORIAL[tutorialStep].testo}
          </Text>
          <Text style={styles.tutorialDots}>
            {PASSI_TUTORIAL.map((_, i) => (i === tutorialStep ? '🟠' : '⚪')).join(' ')}
          </Text>
          <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
            Avanza da solo o tocca Avanti.
          </Text>
          <View style={styles.row}>
            {tutorialStep > 0 && (
              <Bottone testo="⬅️ Indietro" colori={['#607D8B', '#37474F']} piccolo
                onPress={() => setTutorialStep(tutorialStep - 1)} />
            )}
            {tutorialStep < PASSI_TUTORIAL.length - 1 ? (
              <Bottone testo="Avanti ➡️" colori={['#43A047', '#1B5E20']} piccolo
                onPress={() => setTutorialStep(tutorialStep + 1)} />
            ) : (
              <Bottone testo="▶️ GIOCA SUBITO" colori={['#43A047', '#1B5E20']} piccolo
                onPress={() => { chiudiTutorial(); suono('musica'); setScreen('giochi'); }} />
            )}
          </View>
        </View>
      )}

      {/* Bottone chat sempre visibile, anche durante i giochi */}
      {!chatOpen && (
        <Pressable
          style={({ pressed }) => [styles.chatFab, { transform: [{ scale: pressed ? 0.92 : 1 }], opacity: pressed ? 0.9 : 1 }]}
          onPress={() => setChatOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Apri la chat di partita"
        >
          <Text style={styles.chatFabText}>💬 Chat{chatMessages.length ? ` (${chatMessages.length})` : ''}</Text>
        </Pressable>
      )}

      {/* Pannello chat di partita */}
      {chatOpen && (
        <View style={[styles.chatPanel, notteAttiva && styles.chatPanelNotte]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, notteAttiva && styles.titoloNotte]}>💬 Chat di partita</Text>
            <Pressable style={styles.chatClose} onPress={() => setChatOpen(false)}>
              <Text style={styles.chatCloseText}>✖ Chiudi</Text>
            </Pressable>
          </View>
          <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
Chat su questo telefono, durante la partita.
          </Text>
          <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
🛡️ Niente insulti: avvisi 1/3, 2/3, al 3/3 ban. Sblocco: solo host.
          </Text>
          <Text style={styles.chatLabel}>🛡️ Filtro parole cattive</Text>
          {kidsMode ? (
            <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
              🧸 Modalità bambini attiva: filtro MASSIMO sempre, i messaggi
              con parole cattive vengono bloccati del tutto.
            </Text>
          ) : (
            <View style={styles.row}>
              <Pressable
                style={[styles.chatChip, chatFilterLevel === 'normale' && styles.chatChipActive]}
                onPress={() => setChatFilterLevel('normale')}
              >
                <Text style={styles.chatChipText}>🙂 Normale: copre con ****</Text>
              </Pressable>
              <Pressable
                style={[styles.chatChip, chatFilterLevel === 'forte' && styles.chatChipActive]}
                onPress={() => setChatFilterLevel('forte')}
              >
                <Text style={styles.chatChipText}>🛡️ Forte: blocca il messaggio</Text>
              </Pressable>
            </View>
          )}
          {!!chatAvvisoMsg && <Text style={styles.chatWarn}>{chatAvvisoMsg}</Text>}

          <Text style={styles.chatLabel}>Chi scrive?</Text>
          <View style={styles.row}>
            {players.map((p) => (
              <Pressable
                key={p.id}
                style={[styles.chatChip, chatAuthor && chatAuthor.id === p.id && styles.chatChipActive]}
                onPress={() => setChatAuthorId(p.id)}
              >
                <View style={styles.profileRowSmall}>
                  {avatarDi(p, 30)}
                  <Text style={styles.chatChipText}>
                    {p.name}
                    {p.chatBanned ? ' 🚫 bannato' : p.chatBlocked ? ' 🔇 bloccato'
                      : p.chatWarnings ? ` ⚠️ ${p.chatWarnings}/3` : ''}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>

          <ScrollView style={styles.chatHistory} nestedScrollEnabled>
            {chatMessages.length === 0 ? (
              <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>Nessun messaggio ancora: scrivi tu il primo! 🎲</Text>
            ) : (
              chatMessages.map((m) => {
                const autore = players.find((x) => x.id === m.playerId);
                const bio = m.playerBio || (autore ? autore.bio : '');
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.chatBubble,
                      chatAuthor && m.playerId === chatAuthor.id && styles.chatBubbleMine,
                    ]}
                  >
                    <View style={styles.profileRowSmall}>
                      <AvatarGiocatore
                        photo={m.playerPhoto || (autore ? autore.photo : '')}
                        emoji={m.playerAvatarEmoji || (autore ? autore.avatarEmoji : '😀')}
                        colore={m.playerAvatarColor || (autore ? autore.avatarColor : '#8E24AA')}
                        size={34}
                      />
                      <View style={styles.flex}>
                        <Text style={styles.chatBubbleName}>
                          {m.playerName} ·{' '}
                          {new Date(m.time).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                        {!!bio && <Text style={styles.chatBubbleBio}>“{bio}”</Text>}
                      </View>
                    </View>
                    <Text style={m.gift ? styles.chatBubbleGift : m.emoji ? styles.chatBubbleEmoji : styles.chatBubbleText}>{m.text}</Text>
                    {!!autore && (
                      <View style={styles.row}>
                        <Pressable onPress={() => segnalaGiocatoreChat(autore)}>
                          <Text style={styles.chatModText}>🚩 Segnala</Text>
                        </Pressable>
                        <Pressable onPress={() => bloccaGiocatoreChat(autore)}>
                          <Text style={styles.chatModText}>
                            {autore.chatBlocked ? '🔊 Sblocca' : '🔇 Blocca giocatore'}
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>

          <Text style={styles.chatLabel}>🎁 Regali virtuali (gratis)</Text>
          <View style={styles.row}>
            {REGALI_CHAT.map((g) => (
              <Pressable key={g.nome}
                style={({ pressed }) => [styles.giftBtn, { transform: [{ scale: pressed ? 1.2 : 1 }] }]}
                onPress={() => inviaMessaggioChat(`${g.emoji} Regalo: ${g.nome}!`, g.emoji, g.emoji)}>
                <Text style={styles.emojiBtnText}>{g.emoji}</Text>
                <Text style={styles.giftName}>{g.nome}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.chatLabel}>Emoji grandi volanti</Text>
          <View style={styles.row}>
            {EMOJI_CHAT.map((e) => (
              <Pressable
                key={e}
                style={({ pressed }) => [styles.emojiBtn, { transform: [{ scale: pressed ? 1.25 : 1 }] }]}
                onPress={() => inviaMessaggioChat(e, e)}
              >
                <Text style={styles.emojiBtnText}>{e}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.chatLabel}>Messaggi rapidi</Text>
          <View style={styles.row}>
            {MESSAGGI_RAPIDI.map((m) => (
              <Pressable key={m} style={styles.quickChip} onPress={() => inviaMessaggioChat(m)}>
                <Text style={styles.quickChipText}>{m}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.row}>
            <TextInput
              style={[styles.input, styles.flex]}
              placeholder={chatAuthor && chatAuthor.chatBanned
                ? `🚫 ${chatAuthor.name} è bannato dalla chat (3/3)`
                : chatAuthor && chatAuthor.chatBlocked
                  ? `🔇 ${chatAuthor.name} è bloccato dall'host`
                  : chatAuthor ? `Scrivi come ${chatAuthor.name}...` : 'Scrivi un messaggio...'}
              value={chatText}
              onChangeText={setChatText}
              onSubmitEditing={() => { if (inviaMessaggioChat(chatText)) setChatText(''); }}
              returnKeyType="send"
              maxLength={300}
            />
            <Bottone
              testo="Invia"
              colori={['#8E24AA', '#4A148C']}
              piccolo
              onPress={() => { if (inviaMessaggioChat(chatText)) setChatText(''); }}
            />
          </View>
          <Text style={styles.chatLabel}>⚙️ Impostazioni chat (host)</Text>
          <Text style={[styles.small, notteAttiva && styles.piccoloNotte]}>
            Avvisi e ban salvati sul telefono. Lo sblocco dal ban lo fa
            solo l'host, da qui: gli avvisi ripartono da 0/3.
          </Text>
          {players.map((p) => (
            <View key={p.id} style={styles.rowBetween}>
              <Text style={styles.chatBubbleText}>
                {p.name} · avvisi {p.chatWarnings || 0}/3
                {p.chatBanned ? ' · 🚫 BANNATO' : p.chatBlocked ? ' · 🔇 bloccato' : ''}
                {p.chatReports ? ` · 🚩 ${p.chatReports}` : ''}
              </Text>
              <View style={styles.row}>
                {p.chatBanned ? (
                  <Pressable style={styles.quickChip} onPress={() => sbloccaBanChat(p)}>
                    <Text style={styles.quickChipText}>✅ Sblocca ban (host)</Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable style={styles.quickChip} onPress={() => segnalaGiocatoreChat(p)}>
                      <Text style={styles.quickChipText}>🚩 Segnala</Text>
                    </Pressable>
                    <Pressable style={styles.quickChip} onPress={() => bloccaGiocatoreChat(p)}>
                      <Text style={styles.quickChipText}>{p.chatBlocked ? '🔊 Sblocca' : '🔇 Blocca'}</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          ))}
          {chatMessages.length > 0 && (
            <Pressable
              onPress={() =>
                Alert.alert('Cancellare la chat?', 'Lo storico messaggi della serata viene cancellato.', [
                  { text: 'No', style: 'cancel' },
                  { text: 'Sì, cancella', style: 'destructive', onPress: () => setChatMessages([]) },
                ])
              }
            >
              <Text style={styles.remove}>🗑️ Cancella storico chat</Text>
            </Pressable>
          )}
        </View>
      )}
      {appBloccata && storageReady && bloccoBiometrico && (
        <View style={styles.bloccoOverlay} accessibilityViewIsModal>
          <Text style={styles.bloccoEmoji}>🔒</Text>
          <Text style={styles.bloccoTitolo}>Paga Pegno! bloccata</Text>
          <Text style={styles.bloccoTesto}>{sicurezzaStato}</Text>
          <Bottone testo="👆 Sblocca" colori={['#6A1B9A', '#311B92']} onPress={sbloccaApp} />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFF3E0' },
  // Margini grandi e unici: contenuti concentrati al centro,
  // staccati da lati, alto e basso. Colonna max 560 centrata.
  content: { paddingHorizontal: 24, paddingTop: 22, paddingBottom: 120, width: '100%', maxWidth: 520, alignSelf: 'center', },
  confettiLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  gearBtnActive: { backgroundColor: '#000000', borderColor: '#FFFFFF' },
  gearText: { fontSize: 30 },
  // Impostazioni tipo telefono: bianco/nero, lista pulita.
  impostazioniSottotitolo: { fontSize: 16, color: '#424242', marginBottom: 20, lineHeight: 22, paddingHorizontal: 4, },
  impostazioniGruppoWrap: { marginBottom: 24},
  impostazioniGruppoTitolo: {
    fontSize: 15, fontWeight: '900', color: '#37474F',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10, marginLeft: 6,
  },
  impostazioniGruppo: {
    backgroundColor: '#FFFFFF', borderRadius: 18, overflow: 'hidden',
    borderWidth: 2, borderColor: '#000000',
  },
  impostazioneRiga: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 16, paddingHorizontal: 20, minHeight: 76,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1, borderTopColor: '#E0E0E0',
  },
  impostazioneRigaPremuta: { opacity: 0.65 },
  impostazioneIconaBox: {
    width: 46, height: 46, borderRadius: 12, backgroundColor: '#000000',
    alignItems: 'center', justifyContent: 'center',
  },
  impostazioneIcona: { fontSize: 25 },
  impostazioneTesti: { flex: 1 },
  impostazioneNome: { fontSize: 19, fontWeight: '800', color: '#000000' },
  impostazioneNomeOn: { color: '#FFFFFF' },
  impostazioneDescrizione: { fontSize: 15, color: '#37474F', marginTop: 2, lineHeight: 19 },
  impostazioneDescrizioneOn: { color: '#E0E0E0' },
  impostazioneValore: { fontSize: 16, fontWeight: '700', color: '#424242', maxWidth: 130, textAlign: 'right' },
  impostazioneFreccia: { fontSize: 34, lineHeight: 36, fontWeight: '600', color: '#424242' },
  impostazioneOpzione: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14, paddingHorizontal: 20, paddingLeft: 78, minHeight: 62,
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E0E0E0',
  },
  impostazioneOpzioneSelezionata: { backgroundColor: '#000000' },
  impostazioneCheck: {
    width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#000000',
    backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
  },
  impostazioneCheckOn: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  impostazioneCheckText: { fontSize: 19, fontWeight: '900', color: '#000000' },
  impostazioneCheckTextOn: { color: '#000000' },
  impostazioniNota: {
    fontSize: 14, color: '#424242', lineHeight: 20,
    paddingVertical: 14, paddingHorizontal: 20,
    backgroundColor: '#F5F5F5', borderTopWidth: 1, borderTopColor: '#E0E0E0',
  },
  siNoTrack: {
    width: 100, height: 56, borderRadius: 24, borderWidth: 3,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  siNoTrackOn: { backgroundColor: '#000000', borderColor: '#000000' },
  siNoTrackOff: { backgroundColor: '#FFFFFF', borderColor: '#000000' },
  siNoDisabled: { opacity: 0.35 },
  siNoText: { fontSize: 18, fontWeight: '900', minWidth: 34, textAlign: 'center' },
  siNoTextOn: { color: '#FFFFFF' },
  siNoTextOff: { color: '#000000' },
  siNoKnob: { width: 34, height: 34, borderRadius: 17, borderWidth: 2 },
  siNoKnobOn: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF' },
  siNoKnobOff: { backgroundColor: '#000000', borderColor: '#000000' },
  impostazioniBottoneNero: {
    backgroundColor: '#000000', borderRadius: 18, paddingVertical: 18, paddingHorizontal: 22,
    alignItems: 'center', marginBottom: 18, minHeight: 62, justifyContent: 'center',
  },
  impostazioniBottoneNeroText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  iaCreatoreBox: {
    paddingHorizontal: 20, paddingVertical: 16,
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E0E0E0',
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12, alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 8, gap: 10, },
  tab: {
    backgroundColor: '#EDE7F6', borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18, minHeight: 58, justifyContent: 'center',
    borderWidth: 2, borderColor: '#D1C4E9', borderBottomWidth: 5, borderBottomColor: '#9575CD',
  },
  tabActive: { backgroundColor: '#FFCA28', borderColor: '#FF8F00', borderBottomColor: '#E65100' },
  tabText: { fontSize: 17, fontWeight: '800', color: '#4E2600' },
  sectionTitle: { fontSize: 29, fontWeight: '900', color: '#311B92', marginBottom: 10, paddingHorizontal: 4, },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridItem: { width: '47.5%'},
  card: {
    backgroundColor: '#FFFFFF', borderRadius: 28, marginBottom: 14,
    borderWidth: 2, borderColor: '#D1C4E9', borderBottomWidth: 7, borderBottomColor: '#7C4DFF',
    shadowColor: '#311B92', shadowOpacity: 0.18, shadowRadius: 10, elevation: 5,
    paddingVertical: 20,
    paddingHorizontal: 18,
  },
  cardTitle: { fontSize: 26, fontWeight: '900', color: '#6A1B9A', marginBottom: 10 },
  text: { fontSize: 18, color: '#263238', marginVertical: 4 },
  small: { fontSize: 15, color: '#455A64', marginVertical: 6, lineHeight: 21 },
  freno: {
    backgroundColor: '#E3F2FD', borderRadius: 12, padding: 10, fontSize: 16,
    fontWeight: '700', color: '#01579B', marginVertical: 6,
  },
  player: { backgroundColor: '#FFF8E1', borderRadius: 16, padding: 16, marginBottom: 12},
  playerSelected: { borderWidth: 3, borderColor: '#FF9800' },
  playerName: { fontSize: 20, fontWeight: '800', color: '#263238' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  profileRowSmall: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bioText: { fontSize: 16, fontStyle: 'italic', fontWeight: '700', color: '#6A1B9A', marginTop: 2 },
  avatarPick: {
    backgroundColor: '#FFFFFF', borderRadius: 14, padding: 7,
    borderWidth: 2, borderColor: '#FFE0B2',
  },
  avatarPickActive: { borderColor: '#FF9800', backgroundColor: '#FFF3E0' },
  avatarPickText: { fontSize: 28 },
  colorPick: {
    width: 48, height: 48, borderRadius: 19,
    borderWidth: 3, borderColor: '#FFFFFF',
  },
  colorPickActive: { borderColor: '#263238' },
  input: {
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#B0BEC5', borderRadius: 14,
    padding: 14, fontSize: 16, marginVertical: 8,
    minHeight: 56,
  },
  flex: { flex: 1 },
  remove: { color: '#C62828', fontSize: 15, fontWeight: '700' },
  btn: {
    borderRadius: 24, paddingVertical: 18, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', minHeight: 64,
    marginVertical: 7, borderWidth: 2, borderColor: 'rgba(255,255,255,0.65)', overflow: 'hidden',
    shadowColor: '#311B92', shadowOpacity: 0.28, shadowRadius: 8, elevation: 6,
  },
  btnPiccolo: { paddingVertical: 13, minHeight: 58},
  btnText: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  btnTextPiccolo: { fontSize: 16 },
  obbligo: {
    backgroundColor: '#F3E5F5', borderRadius: 18, padding: 20, fontSize: 22,
    fontWeight: '800', color: '#4A148C', marginVertical: 14, textAlign: 'center',
    borderWidth: 2, borderColor: '#CE93D8',
  },
  diceRow: {
    flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center',
    gap: 10, marginVertical: 14,
  },
  stilePick: {
    width: '46.5%', backgroundColor: '#FFF8E1', borderRadius: 18, padding: 14,
    alignItems: 'center', borderWidth: 2, borderColor: '#FFE0B2',
    borderBottomWidth: 5, borderBottomColor: '#FFB74D',
  },
  stilePickActive: { borderColor: '#FF9800', backgroundColor: '#FFF3E0' },
  stilePickLocked: { opacity: 0.55 },
  stilePickText: {
    fontSize: 16, fontWeight: '900', color: '#263238',
    textAlign: 'center', marginTop: 6,
  },
  sfondoPreview: {
    width: 92, height: 64, borderRadius: 14, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#B0BEC5',
  },
  sfondoPreviewHeader: { position: 'absolute', top: 0, left: 0, right: 0, height: 20 },
  sfondoPreviewEmoji: { fontSize: 30, marginTop: 14 },
  wheelPointer: { fontSize: 30, textAlign: 'center', color: '#E53935', marginBottom: -8, zIndex: 2 },
  wheel: {
    width: 264, height: 264, borderRadius: 132, backgroundColor: '#FFF8E1',
    alignSelf: 'center', marginVertical: 12, borderWidth: 8, borderColor: '#8E24AA',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 10, elevation: 6,
  },
  wheelDot: { position: 'absolute', width: 34, height: 34, borderRadius: 17, marginLeft: -17, marginTop: -17, borderWidth: 2, borderColor: '#FFFFFF' },
  wheelCenter: { fontSize: 72 },
  quizQ: { fontSize: 24, fontWeight: '900', color: '#263238', marginVertical: 12, textAlign: 'center' },
  reactionBox: {
    height: 220, borderRadius: 22, backgroundColor: '#ECEFF1', alignItems: 'center',
    justifyContent: 'center', marginVertical: 12, borderBottomWidth: 8, borderBottomColor: '#B0BEC5',
  },
  reactionWait: { backgroundColor: '#EF9A9A', borderBottomColor: '#C62828' },
  reactionGo: { backgroundColor: '#66BB6A', borderBottomColor: '#2E7D32' },
  reactionEarly: { backgroundColor: '#FFE082', borderBottomColor: '#F9A825' },
  reactionText: { fontSize: 30, fontWeight: '900', color: '#263238', textAlign: 'center', paddingHorizontal: 12 },
  trofeoGrande: {
    backgroundColor: '#FFF8E1', borderRadius: 26, padding: 24, marginVertical: 16,
    alignItems: 'center', borderWidth: 5, borderColor: '#FFC107',
    borderBottomWidth: 10, borderBottomColor: '#FF8F00',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, elevation: 8,
  },
  trofeoGrandeEmoji: { fontSize: 84, textAlign: 'center' },
  trofeoGrandeTitolo: { fontSize: 38, fontWeight: '900', color: '#E65100', textAlign: 'center' },
  trofeoGrandeNome: { fontSize: 34, fontWeight: '900', color: '#6A1B9A', textAlign: 'center', marginVertical: 4 },
  trofeoGrandeSub: { fontSize: 19, fontWeight: '800', color: '#4E2600', textAlign: 'center' },
  trofeoGrandeAcqua: {
    fontSize: 17, fontWeight: '800', color: '#01579B', textAlign: 'center',
    backgroundColor: '#E3F2FD', borderRadius: 12, padding: 10, marginTop: 10,
  },
  livelloBadge: {
    alignSelf: 'flex-start', color: '#263238', fontSize: 16, fontWeight: '900',
    borderRadius: 999, paddingVertical: 5, paddingHorizontal: 12, marginVertical: 6,
    overflow: 'hidden',
  },
  progressTrack: {
    height: 16, borderRadius: 999, backgroundColor: '#ECEFF1',
    overflow: 'hidden', marginVertical: 6,
  },
  progressFill: { height: 16, borderRadius: 999 },
  adPlaceholder: {
    backgroundColor: '#ECEFF1', borderRadius: 18, padding: 20, marginVertical: 14,
    borderWidth: 2, borderStyle: 'dashed', borderColor: '#90A4AE', alignItems: 'center',
  },
  adTitle: { fontSize: 22, fontWeight: '900', color: '#455A64' },
  adText: { fontSize: 15, color: '#546E7A', textAlign: 'center', marginTop: 6 },
  noAds: {
    backgroundColor: '#E8EAF6', borderRadius: 18, padding: 18, marginVertical: 14,
    borderWidth: 2, borderColor: '#7986CB', alignItems: 'center',
  },
  noAdsText: { fontSize: 17, fontWeight: '900', color: '#283593', textAlign: 'center' },
  premiumHero: {
    backgroundColor: '#311B92', borderRadius: 26, padding: 26, marginVertical: 16,
    alignItems: 'center', borderWidth: 4, borderColor: '#FFD54F',
    borderBottomWidth: 10, borderBottomColor: '#FF8F00',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, elevation: 8,
  },
  premiumEmoji: { fontSize: 64, textAlign: 'center' },
  premiumPrice: { fontSize: 46, fontWeight: '900', color: '#FFEB3B', textAlign: 'center' },
  premiumSub: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', textAlign: 'center', marginTop: 6 },
  premiumCard: { borderColor: '#FFD54F', borderBottomColor: '#FF8F00' },
  btnDisabled: { backgroundColor: '#90A4AE', borderBottomColor: '#607D8B', borderBottomWidth: 7, opacity: 0.65 },
  premiumIcons: { fontSize: 44, textAlign: 'center', marginVertical: 8 },
  premiumIconsLocked: { fontSize: 44, textAlign: 'center', marginVertical: 8, opacity: 0.3 },
  flyingLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40 },
  flyingEmoji: { position: 'absolute', bottom: 90, fontSize: 76 },
  videoFrame: {
    height: 440, borderRadius: 24, overflow: 'hidden', backgroundColor: '#000000',
    borderWidth: 4, borderColor: '#FFC107', marginVertical: 14, position: 'relative',
  },
  videoCamera: { flex: 1 },
  videoPlaceholder: { alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#263238' },
  videoPlaceholderText: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', textAlign: 'center' },
  videoTopBar: {
    position: 'absolute', top: 0, left: 0, right: 0, padding: 12,
    backgroundColor: 'rgba(106,27,154,0.88)', alignItems: 'center',
  },
  videoTopText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  videoBottomBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0, padding: 12,
    backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center',
  },
  videoBottomText: { color: '#FFEB3B', fontSize: 18, fontWeight: '900', textAlign: 'center' },
  giftBtn: {
    alignItems: 'center', backgroundColor: '#FFF8E1', borderRadius: 16,
    borderWidth: 2, borderColor: '#FFC107', paddingVertical: 8, paddingHorizontal: 12, margin: 4,
  },
  giftName: { fontSize: 14, fontWeight: '900', color: '#E65100' },
  chatBubbleGift: { fontSize: 30, fontWeight: '900', color: '#6A1B9A' },
  chatFab: {
    position: 'absolute', right: 28, bottom: 36, zIndex: 50, minHeight: 62, justifyContent: 'center',
    backgroundColor: '#8E24AA', borderRadius: 999, paddingVertical: 17, paddingHorizontal: 24,
    borderBottomWidth: 7, borderBottomColor: '#4A148C',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, elevation: 10,
  },
  chatFabText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  chatPanel: {
    position: 'absolute', left: 28, right: 28, bottom: 28, maxHeight: '84%', zIndex: 60,
    backgroundColor: '#FFFFFF', borderRadius: 28,
    paddingHorizontal: 22, paddingTop: 22, paddingBottom: 34, borderTopWidth: 5, borderTopColor: '#8E24AA',
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, elevation: 14,
  },
  chatClose: {
    backgroundColor: '#FCE4EC', borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18,
    borderBottomWidth: 4, borderBottomColor: '#F48FB1',
    minHeight: 52,
    justifyContent: 'center',
  },
  chatCloseText: { fontSize: 16, fontWeight: '900', color: '#880E4F' },
  chatLabel: { fontSize: 17, fontWeight: '900', color: '#6A1B9A', marginTop: 8, marginBottom: 4 },
  chatChip: {
    backgroundColor: '#F3E5F5', borderRadius: 999, paddingVertical: 11, paddingHorizontal: 16,
    borderBottomWidth: 4, borderBottomColor: '#CE93D8',
    minHeight: 50,
    justifyContent: 'center',
  },
  chatChipActive: { backgroundColor: '#FF9800', borderBottomColor: '#E65100' },
  chatChipText: { fontSize: 16, fontWeight: '900', color: '#4E2600' },
  chatHistory: {
    maxHeight: 220, backgroundColor: '#FFF8E1', borderRadius: 16, padding: 14,
    borderWidth: 2, borderColor: '#FFCC80', marginVertical: 10,
  },
  chatBubble: {
    backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, marginBottom: 10,
    alignSelf: 'flex-start', maxWidth: '86%', borderWidth: 1, borderColor: '#FFE0B2',
  },
  chatBubbleMine: { alignSelf: 'flex-end', backgroundColor: '#F3E5F5', borderColor: '#CE93D8' },
  chatBubbleName: { fontSize: 14, fontWeight: '800', color: '#37474F' },
  chatBubbleBio: { fontSize: 14, fontStyle: 'italic', fontWeight: '700', color: '#8E24AA' },
  chatBubbleText: { fontSize: 18, color: '#263238', fontWeight: '700' },
  chatBubbleEmoji: { fontSize: 44 },
  chatWarn: {
    backgroundColor: '#FFF3E0', borderRadius: 14, borderWidth: 2,
    borderColor: '#FF9800', padding: 14, marginVertical: 8,
    fontSize: 16, fontWeight: '800', color: '#E65100',
  },
  chatModText: { fontSize: 14, fontWeight: '900', color: '#880E4F', paddingVertical: 4 },
  emojiBtn: {
    backgroundColor: '#FFF3E0', borderRadius: 16, padding: 10,
    borderBottomWidth: 4, borderBottomColor: '#FFB74D',
  },
  emojiBtnText: { fontSize: 34 },
  quickChip: {
    backgroundColor: '#E3F2FD', borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16,
    borderBottomWidth: 3, borderBottomColor: '#90CAF9',
    minHeight: 48,
    justifyContent: 'center',
  },
  quickChipText: { fontSize: 15, fontWeight: '800', color: '#01579B' },
  mascotteFace: { fontSize: 96, textAlign: 'center', marginVertical: 6 },
  mascotteNome: { fontSize: 34, fontWeight: '900', textAlign: 'center' },
  mascotteBubble: {
    backgroundColor: '#FFF8E1', borderRadius: 18, borderWidth: 3,
    borderColor: '#FFC107', padding: 18, marginVertical: 16,
  },
  mascotteBubbleText: { fontSize: 20, fontWeight: '800', color: '#4E342E', textAlign: 'center' },
  ascoltoSpia: {
    marginTop: 14, backgroundColor: '#C62828', borderRadius: 16,
    borderWidth: 3, borderColor: '#FFCDD2', paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 4,
    minHeight: 56,
    justifyContent: 'center',
  },
  ascoltoSpiaText: {
    color: '#FFFFFF', fontSize: 16, fontWeight: '900', textAlign: 'center',
  },
  senzaTelefonoNome: {
    fontSize: 40, fontWeight: '900', color: '#263238',
    textAlign: 'center', marginVertical: 10,
  },
  langChip: {
    backgroundColor: '#E0F2F1', borderRadius: 999, paddingVertical: 11, paddingHorizontal: 16,
    borderBottomWidth: 4, borderBottomColor: '#80CBC4',
    minHeight: 50,
    justifyContent: 'center',
  },
  langChipActive: { backgroundColor: '#FF9800', borderBottomColor: '#E65100' },
  langChipText: { fontSize: 16, fontWeight: '900', color: '#263238' },
  roomCard: {
    backgroundColor: '#E0F2F1', borderRadius: 18, padding: 18, marginBottom: 14,
    borderWidth: 2, borderColor: '#80CBC4', borderBottomWidth: 6, borderBottomColor: '#00897B',
  },
  footer: { textAlign: 'center', color: '#78909C', fontSize: 14, marginTop: 18, paddingHorizontal: 16, paddingBottom: 10, },
  // Prima schermata bellissima (hero) + qualità
  // Modalità notte: colori scuri, testo chiaro e leggibile
  cardNotte: { backgroundColor: '#23233F', borderColor: '#3949AB', borderBottomColor: '#1A237E' },
  titoloNotte: { color: '#CE93D8' },
  testoNotte: { color: '#ECEFF1' },
  piccoloNotte: { color: '#B0BEC5' },
  playerNotte: { backgroundColor: '#2E2E52' },
  inputNotte: { backgroundColor: '#1B1B3A', borderColor: '#5E35B1', color: '#FFFFFF' },
  chatPanelNotte: { backgroundColor: '#23233F', borderTopColor: '#7C4DFF' },
  // Tutorial breve
  tutorialPanel: {
    position: 'absolute', left: 28, right: 28, bottom: 28, maxHeight: '86%', zIndex: 70,
    backgroundColor: '#FFFFFF', borderRadius: 28,
    paddingHorizontal: 24, paddingTop: 24, paddingBottom: 36, borderTopWidth: 6, borderTopColor: '#FF9800',
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 14, elevation: 16,
  },
  tutorialEmoji: { fontSize: 84, textAlign: 'center', marginVertical: 8 },
  tutorialTitolo: { fontSize: 30, fontWeight: '900', color: '#6A1B9A', textAlign: 'center' },
  tutorialTesto: { fontSize: 20, fontWeight: '700', color: '#263238', textAlign: 'center', marginVertical: 12, lineHeight: 28 },
  tutorialDots: { fontSize: 20, textAlign: 'center', marginVertical: 6 },
  bloccoOverlay: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 99,
    backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', padding: 28,
  },
  bloccoEmoji: { fontSize: 84, textAlign: 'center' },
  bloccoTitolo: { fontSize: 34, fontWeight: '900', color: '#FFFFFF', textAlign: 'center', marginVertical: 12 },
  bloccoTesto: { fontSize: 20, fontWeight: '700', color: '#FFFFFF', textAlign: 'center', marginBottom: 20, lineHeight: 28 },

  // --- Home stile gioco mobile (disposizione foto, grafica nostra) ---
  gameTopBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14,
    backgroundColor: '#2A0A5E', borderRadius: 28, paddingHorizontal: 14, paddingVertical: 12,
    borderWidth: 2, borderColor: '#7C4DFF', borderBottomWidth: 7, borderBottomColor: '#FF2E88',
    shadowColor: '#1A0533', shadowOpacity: 0.45, shadowRadius: 14, elevation: 10,
  },
  gameProfileBtn: {
    width: 56, height: 56, borderRadius: 16, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: '#FFEB3B',
  },
  gameTopEmoji: { fontSize: 32 },
  gameLevelBadge: {
    position: 'absolute', top: -8, right: -8, minWidth: 28, height: 28, borderRadius: 14,
    backgroundColor: '#FF9800', borderWidth: 2, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
  },
  gameLevelBadgeText: { fontSize: 15 },
  gamePill: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#062A5E', borderRadius: 999, paddingVertical: 7, minHeight: 56,
    paddingLeft: 10, paddingRight: 5, borderWidth: 2, borderColor: '#42A5F5',
  },
  gamePillEmoji: { fontSize: 24 },
  gamePillText: { flex: 1, color: '#FFFFFF', fontSize: 19, fontWeight: '900', textAlign: 'center' },
  gamePlus: {
    width: 32, height: 32, borderRadius: 9, backgroundColor: '#43A047',
    alignItems: 'center', justifyContent: 'center',
    borderBottomWidth: 4, borderBottomColor: '#1B5E20',
  },
  gamePlusText: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', lineHeight: 27 },
  topBarTitle: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', letterSpacing: 0.3 },
  topBarSub: { color: '#FFD54F', fontSize: 14, fontWeight: '900', marginTop: 1 },
  topBarActions: {
    flexDirection: 'row', gap: 6, backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 22, padding: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
  },
  topBarBtn: {
    width: 58, minHeight: 58, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: '#FFCA28', paddingVertical: 5,
  },
  topBarBtnActive: { backgroundColor: '#FFEB3B' },
  topBarBtnEmoji: { fontSize: 23, lineHeight: 26 },
  topBarBtnText: { fontSize: 13, fontWeight: '900', color: '#263238' },
  gameGearBtn: {
    width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: '#000000',
  },
  gameScene: {
    backgroundColor: '#1565C0', borderRadius: 30, paddingHorizontal: 20, paddingVertical: 18, marginBottom: 16,
    borderWidth: 4, borderColor: '#42A5F5', borderBottomWidth: 12, borderBottomColor: '#0D47A1',
    overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, elevation: 9,
  },
  gameSceneNotte: { backgroundColor: '#101038', borderColor: '#5E35B1', borderBottomColor: '#311B92' },
  gameStars: { textAlign: 'center', fontSize: 20, marginBottom: 8 },
  gameBadge: {
    position: 'absolute', top: -8, right: -6, minWidth: 28, height: 28, borderRadius: 14,
    backgroundColor: '#E53935', borderWidth: 2, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, zIndex: 5,
  },
  gameBadgeText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  gameDiceName: {
    backgroundColor: '#FFEB3B', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5,
    marginTop: 8, borderBottomWidth: 4, borderBottomColor: '#F9A825',
  },
  gameDiceNameText: { fontSize: 16, fontWeight: '900', color: '#4E2600' },
  gameDiceBubble: {
    backgroundColor: '#FFFFFF', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10,
    fontSize: 15, fontWeight: '800', color: '#263238', textAlign: 'center', marginTop: 8,
    overflow: 'hidden',
  },
  gameBigBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 26, paddingVertical: 22, paddingHorizontal: 24, minHeight: 96,
    borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)',
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, elevation: 7,
  },
  gameBtnBlue: { backgroundColor: '#1E88E5', borderBottomWidth: 9, borderBottomColor: '#0D47A1' },
  gameBigBtnEmoji: { fontSize: 42 },
  gameBigBtnTitle: { color: '#FFFFFF', fontSize: 34, fontWeight: '900' },
  gameBigBtnSub: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  gameBigBtnArrow: { fontSize: 28 },
  gameLeagueBar: {
    backgroundColor: 'rgba(6,42,94,0.75)', borderRadius: 16, padding: 16, marginTop: 16,
  },
  gameLeagueText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', marginBottom: 7 },
  gameLeagueTrack: { height: 16, borderRadius: 999, backgroundColor: '#062A5E', overflow: 'hidden' },
  gameLeagueFill: { height: 16, borderRadius: 999, backgroundColor: '#FFCA28' },
  gameChestsTitle: {
    color: '#FFFFFF', fontSize: 20, fontWeight: '900', textAlign: 'center', marginTop: 16, marginBottom: 10,
  },
  gameChestsRow: { flexDirection: 'row', gap: 8 },
  gameChest: {
    flex: 1, backgroundColor: '#ECEFF1', borderRadius: 18, paddingTop: 22, paddingBottom: 12,
    paddingHorizontal: 4, alignItems: 'center',
    borderWidth: 3, borderColor: '#B0BEC5', borderBottomWidth: 8, borderBottomColor: '#78909C',
  },
  gameChestDone: { opacity: 0.72 },
  gameChestRibbon: {
    position: 'absolute', top: -2, left: -2, right: -2,
    backgroundColor: '#FB8C00', borderTopLeftRadius: 16, borderTopRightRadius: 16,
    paddingVertical: 4, alignItems: 'center',
  },
  gameChestRibbonDone: { backgroundColor: '#43A047' },
  gameChestRibbonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', textAlign: 'center' },
  gameChestEmoji: { fontSize: 44, marginTop: 8 },
  gameChestIcon: { fontSize: 24, marginTop: -8 },
  gameChestName: { fontSize: 14, fontWeight: '900', color: '#263238', textAlign: 'center', marginTop: 4 },
  gameChestWhen: { fontSize: 14, fontWeight: '900', color: '#E65100', textAlign: 'center' },
  gameGround: {
    height: 16, borderRadius: 999, backgroundColor: '#2E7D32', marginTop: 16,
    borderTopWidth: 5, borderTopColor: '#66BB6A',
  },
  // --- Navigazione pulita 0.3.1: header, righe menu, home essenziale ---
  navHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14,
    backgroundColor: '#2A0A5E', borderRadius: 28, paddingHorizontal: 12, paddingVertical: 12,
    borderWidth: 2, borderColor: '#7C4DFF', borderBottomWidth: 7, borderBottomColor: '#FF2E88',
    shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 8, elevation: 6,
  },
  navHeaderNotte: { backgroundColor: '#1B1B3A', borderBottomColor: '#311B92' },
  navBack: {
    backgroundColor: '#FFFFFF', borderRadius: 999, paddingVertical: 11, minHeight: 58, justifyContent: 'center',
    paddingHorizontal: 16, borderBottomWidth: 4, borderBottomColor: '#CE93D8',
  },
  navBackText: { fontSize: 16, fontWeight: '900', color: '#4A148C' },
  navTitle: { flex: 1, color: '#FFFFFF', fontSize: 24, fontWeight: '900', textAlign: 'center' },
  menuRiga: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 78,
    backgroundColor: '#FFFFFF', borderRadius: 24, paddingHorizontal: 18, paddingVertical: 15, marginBottom: 10,
    borderWidth: 2, borderColor: '#D1C4E9', borderBottomWidth: 6, borderBottomColor: '#7C4DFF',
    shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 6, elevation: 3,
  },
  menuRigaNotte: { backgroundColor: '#1E1E42', borderColor: '#5E35B1', borderBottomColor: '#311B92' },
  menuEmoji: { fontSize: 34 },
  menuNome: { fontSize: 20, fontWeight: '900', color: '#263238' },
  menuDescrizione: { fontSize: 14, fontWeight: '700', color: '#455A64', marginTop: 2 },
  menuFreccia: { fontSize: 34, lineHeight: 36, fontWeight: '300', color: '#9E9E9E' },
  menuBadge: {
    minWidth: 28, height: 28, borderRadius: 14, backgroundColor: '#E53935',
    borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center',
    justifyContent: 'center', paddingHorizontal: 5,
  },
  homeDiceCol: { alignItems: 'center' },
  homeGioca: { marginBottom: 16},
  homeGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  homeTile: {
    width: '48%', minHeight: 138, justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 28, paddingHorizontal: 12, paddingVertical: 16,
    marginBottom: 12, alignItems: 'center',
    borderWidth: 2, borderColor: '#D1C4E9', borderBottomWidth: 8, borderBottomColor: '#7C4DFF', overflow: 'hidden',
    shadowColor: '#311B92', shadowOpacity: 0.38, shadowRadius: 14, elevation: 9,
  },
  tileGloss: {
    position: 'absolute', top: 0, left: 0, right: 0, height: '46%',
    backgroundColor: 'rgba(255,255,255,0.22)', borderBottomLeftRadius: 60, borderBottomRightRadius: 60,
  },
  tileCerchio1: {
    position: 'absolute', top: -26, right: -18, width: 84, height: 84, borderRadius: 42,
    backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 10, borderColor: 'rgba(255,255,255,0.14)',
  },
  tileCerchio2: {
    position: 'absolute', bottom: -30, left: -20, width: 76, height: 76, borderRadius: 38,
    backgroundColor: 'rgba(0,0,0,0.10)',
  },
  btnGloss: {
    position: 'absolute', top: 0, left: 0, right: 0, height: '48%',
    backgroundColor: 'rgba(255,255,255,0.20)', borderBottomLeftRadius: 50, borderBottomRightRadius: 50,
  },
  homeTileIcon: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFCA28',
  },
  homeTileEmoji: { fontSize: 36 },
  homeTileNome: { fontSize: 19, fontWeight: '900', color: '#263238', marginTop: 8, textAlign: 'center' },
  homeTileNomeVivo: { color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3 },
  homeTileSottoVivo: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 3 },
  homeTilePlay: {
    marginTop: 9, backgroundColor: '#FFFFFF', borderRadius: 999,
    paddingHorizontal: 14, paddingVertical: 5, borderBottomWidth: 3, borderBottomColor: 'rgba(0,0,0,0.3)',
  },
  homeTilePlayText: { fontSize: 14, fontWeight: '900', color: '#311B92' },
  sezioneTitoloHome: { fontSize: 22, fontWeight: '900', color: '#311B92', marginTop: 16, marginBottom: 10, paddingHorizontal: 4, },
  // Preferiti giochi
  favRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 4 },
  favStar: { fontSize: 28 },
  favText: { fontSize: 15, fontWeight: '900', color: '#E65100' },
  // Personalizza Dadi/Sfondi: carte collezionabili stile foto
  personalizzaTop: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14,
    backgroundColor: '#0D47A1', borderRadius: 22, padding: 16,
    borderBottomWidth: 6, borderBottomColor: '#062A5E',
  },
  personalizzaTabs: { flexDirection: 'row', gap: 8, marginVertical: 16, alignItems: 'stretch' },
  personalizzaTab: {
    flex: 1, backgroundColor: '#1565C0', borderRadius: 16, paddingVertical: 12,
    paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center',
    borderBottomWidth: 6, borderBottomColor: '#0D47A1', position: 'relative',
  },
  personalizzaTabActive: { backgroundColor: '#42A5F5', borderBottomColor: '#1565C0' },
  personalizzaTabGhost: { backgroundColor: '#0D47A1' },
  personalizzaTabGhostText: { color: '#BBDEFB', fontSize: 15, fontWeight: '900', textAlign: 'center' },
  personalizzaTabText: { color: '#BBDEFB', fontSize: 20, fontWeight: '900', textAlign: 'center' },
  personalizzaTabTextActive: { color: '#FFFFFF' },
  personalizzaBadge: {
    position: 'absolute', top: -8, right: -2, backgroundColor: '#E53935',
    borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2,
    borderWidth: 2, borderColor: '#FFFFFF',
  },
  personalizzaBadgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  personalizzaInUso: {
    backgroundColor: '#FFF8E1', borderRadius: 18, padding: 16, marginBottom: 10,
    borderWidth: 3, borderColor: '#FFCA28', alignItems: 'center',
  },
  personalizzaInUsoText: { fontSize: 16, fontWeight: '900', color: '#4E342E', textAlign: 'center' },
  carteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },
  cartaCollezione: {
    width: '46.5%', backgroundColor: '#2E7D32', borderRadius: 20, padding: 14,
    marginBottom: 14, borderWidth: 4, borderBottomWidth: 8, position: 'relative',
    shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, elevation: 6,
  },
  cartaInUso: { backgroundColor: '#388E3C', shadowOpacity: 0.45, elevation: 10 },
  cartaBloccata: { opacity: 0.82 },
  cartaInUsoRibbon: {
    position: 'absolute', top: -12, right: 8, zIndex: 2, backgroundColor: '#FFEB3B',
    borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3,
    borderWidth: 2, borderColor: '#F9A825',
  },
  cartaInUsoRibbonText: { fontSize: 13, fontWeight: '900', color: '#4E342E' },
  cartaCollezioneTag: {
    alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3,
    marginBottom: 6, borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)',
  },
  cartaCollezioneTagText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  cartaNome: { color: '#FFFFFF', fontSize: 21, fontWeight: '900', textAlign: 'center' },
  cartaRarita: { color: '#FFF8E1', fontSize: 14, fontWeight: '900', textAlign: 'center', marginBottom: 8 },
  cartaAnteprimaDado: {
    height: 92, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    marginBottom: 10, position: 'relative',
  },
  cartaAnteprimaFaccia: { fontSize: 64, lineHeight: 70, textAlign: 'center' },
  cartaAnteprimaEmoji: { position: 'absolute', top: 4, right: 8, fontSize: 24 },
  cartaAnteprimaSfondo: {
    height: 92, borderRadius: 18, overflow: 'hidden', alignItems: 'center',
    justifyContent: 'center', marginBottom: 10, borderWidth: 3,
  },
  cartaAnteprimaSfondoHeader: { position: 'absolute', top: 0, left: 0, right: 0, height: 26 },
  cartaAnteprimaSfondoEmoji: { fontSize: 40, marginTop: 18 },
  cartaAnteprimaDecorazione: { fontSize: 13, textAlign: 'center', marginTop: 2 },
  cartaStatRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  cartaStatNome: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', width: 52 },
  cartaStatBarre: { flexDirection: 'row', gap: 3, flex: 1 },
  cartaStatBarra: { flex: 1, height: 10, borderRadius: 3, backgroundColor: 'rgba(0,0,0,0.35)' },
  cartaStatBarraPiena: { backgroundColor: '#FFEB3B' },
  cartaLivelloRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 8 },
  cartaLivelloBadge: {
    width: 30, height: 30, borderRadius: 8, backgroundColor: '#FFCA28',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#FF8F00',
  },
  cartaLivelloBadgeText: { fontSize: 16, fontWeight: '900', color: '#4E342E' },
  cartaProgressoTrack: {
    flex: 1, height: 16, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.4)',
    overflow: 'hidden',
  },
  cartaProgressoFill: { height: 16, borderRadius: 999, backgroundColor: '#FFCA28' },
  cartaProgressoText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  cartaUsaBtn: {
    backgroundColor: '#1E88E5', borderRadius: 14, paddingVertical: 10,
    alignItems: 'center', marginBottom: 8,
    borderBottomWidth: 5, borderBottomColor: '#0D47A1',
  },
  cartaUsaBtnInUso: { backgroundColor: '#43A047', borderBottomColor: '#1B5E20' },
  cartaUsaText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  cartaMiglioraBtn: {
    backgroundColor: '#7CB342', borderRadius: 14, paddingVertical: 9,
    alignItems: 'center', borderBottomWidth: 5, borderBottomColor: '#33691E',
  },
  cartaMiglioraBtnSpento: { opacity: 0.65 },
  cartaMiglioraText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', textAlign: 'center' },
  hubVip: { alignSelf:'center', backgroundColor:'#4A148C', borderRadius:999, paddingHorizontal:18, paddingVertical:10, marginBottom:12, borderWidth:2, borderColor:'#FFCA28' },
  hubVipText: { color:'#FFECB3', fontSize:16, fontWeight:'900' },
  tavoloGioco: { backgroundColor:'#5D4037', alignItems:'center', borderWidth:4, borderColor:'#FFCC80' },
  tavoloEmoji: { fontSize:52, textAlign:'center' },
  tavoloTurno: { color:'#FFFFFF', fontSize:24, fontWeight:'900', textAlign:'center' },
  tavoloSub: { color:'#FFE0B2', fontSize:16, fontWeight:'700', textAlign:'center' },
  modalitaCard: { width:'47.5%', minHeight:168, borderRadius:26, padding:18, marginBottom:14, alignItems:'center', justifyContent:'center', borderWidth:3, borderColor:'rgba(255,255,255,0.75)', borderBottomWidth:8, borderBottomColor:'rgba(0,0,0,0.35)' },
  modalitaEmoji: { fontSize:54, textAlign:'center' },
  modalitaNome: { color:'#FFFFFF', fontSize:21, fontWeight:'900', textAlign:'center', marginTop:6 },
  modalitaSub: { color:'#FFFFFF', fontSize:14, fontWeight:'800', textAlign:'center', marginTop:4 },
  filtroRow: { flexDirection:'row', gap:8, marginBottom:8, backgroundColor:'#2A0A5E', borderRadius:26, padding:7, borderWidth:2, borderColor:'#7C4DFF' },
  filtroBtn: { flex:1, minHeight:68, borderRadius:20, padding:12, alignItems:'center', justifyContent:'center', backgroundColor:'rgba(255,255,255,0.12)', borderWidth:2, borderColor:'transparent' },
  filtroBtnAttivo: { backgroundColor:'#FF2E88', borderColor:'#FFCA28', borderBottomWidth:5, borderBottomColor:'#AD1457' },
  filtroNome: { fontSize:20, fontWeight:'900', color:'#FFFFFF', textAlign:'center' },
  filtroSotto: { fontSize:12, fontWeight:'800', color:'#D1C4E9', textAlign:'center', marginTop:2 },
  filtroNomeAttivo: { color:'#FFFFFF' },
  partitaBar: { backgroundColor:'#311B92', borderRadius:20, padding:14, marginBottom:14, borderWidth:3, borderColor:'#FFCA28' },
  partitaBarText: { color:'#FFFFFF', fontSize:16, fontWeight:'900', textAlign:'center', marginBottom:8 },
  timerGrande: { fontSize:44, fontWeight:'900', color:'#E53935', textAlign:'center', marginVertical:8 },
});
