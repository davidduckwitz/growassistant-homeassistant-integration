/**
 * training.js – Pflanzentraining (Topping, LST, Mainlining): Auswahl je Pflanze, Anleitungen und Tipps.
 * Reine Logik ohne DOM (wird auch vom Hintergrund-Dienst der Home-Assistant-App genutzt).
 *
 * plant.training = { topping: bool, lst: bool, mainlining: bool }
 * Fehlt das Feld (Pflanzen von vor dieser Funktion), gelten Topping und LST als gewählt – so wie die App vorher
 * deren Aufgaben immer gezeigt hat.
 *
 * Aufgaben in db.js mit `training: '<methode>'` erscheinen nur, wenn die Methode gewählt ist.
 */

export const TRAINING_ORDER = ['lst', 'topping', 'mainlining'];

export const TRAINING_METHODS = {
  lst: {
    label: 'LST (Low Stress Training)',
    short: 'Triebe sanft herunterbinden – flaches, gleichmäßiges Blätterdach ohne Schnitt.',
    icon: 'git-branch',
    autoOk: true,
    when: 'Ab dem 3.–4. Nodium während des ganzen Wachstums, sanft noch in den ersten 1–2 Wochen der Blüte (Stretch).',
    steps: [
      'Weichen Bindedraht oder Pflanzenbinder bereitlegen; am Topfrand Haken oder Löcher zum Festbinden vorsehen.',
      'Den Haupttrieb langsam zur Seite biegen, bis er etwa waagerecht liegt, und locker am Topfrand fixieren.',
      'Die Seitentriebe wachsen jetzt nach oben: sie nach außen spreizen und ebenfalls flach binden, sodass alle Spitzen auf einer Höhe liegen.',
      'Alle 3–4 Tage nachbinden: Triebe, die herausragen, weiter herunterziehen; Bindungen lockern, damit sie nicht einschneiden.',
      'Ziel: ein flaches, gleichmäßiges Blätterdach mit vielen Spitzen im gleichen Abstand zur Lampe.',
    ],
    tips: [
      'Langsam und in mehreren Schritten biegen – lieber öfter wenig als einmal viel.',
      'Bricht ein Trieb ein, mit Klebeband schienen; er heilt meist in wenigen Tagen.',
      'Funktioniert auch bei Autoflowern sehr gut, weil es kaum Stress verursacht.',
    ],
    mistakes: [
      'Zu viel Kraft auf einmal – der Trieb knickt.',
      'Bindungen zu fest oder vergessen: sie schneiden mit dem Dickenwachstum ein.',
      'Spät in der Blüte noch stark biegen – die Pflanze kann sich nicht mehr ausrichten.',
    ],
  },
  topping: {
    label: 'Topping',
    short: 'Haupttrieb kappen – aus einer Spitze werden zwei Haupttriebe.',
    icon: 'scissors',
    autoOk: false,
    when: 'Im Wachstum, sobald die Pflanze 5–6 Nodien hat und gesund wächst; mindestens 2 Wochen vor der Umstellung auf 12/12.',
    steps: [
      'Eine saubere, scharfe Schere oder Klinge mit Alkohol desinfizieren.',
      'Den Haupttrieb direkt über dem 4. oder 5. Nodium abschneiden – nur die neueste Triebspitze, die zwei Seitentriebe an diesem Nodium bleiben stehen.',
      'Die Pflanze 3–7 Tage erholen lassen (kein weiteres Training, nicht umtopfen).',
      'Die zwei neuen Haupttriebe mit LST nach außen leiten, damit sie gleichmäßig Licht bekommen.',
      'Optional: jeden neuen Haupttrieb nach weiteren 3–4 Nodien erneut toppen (Doppel-Topping → 4 Haupttriebe).',
    ],
    tips: [
      'Topping verlängert das Wachstum um etwa eine Woche – das im Zeitplan einrechnen.',
      'Kombiniert mit LST entsteht ein breites, flaches Blätterdach statt einer einzelnen Spitze.',
      'Nur photoperiodische Pflanzen toppen.',
    ],
    mistakes: [
      'Zu früh toppen (unter 3–4 Nodien) – die Pflanze erholt sich langsam.',
      'Toppen in der Blüte – kostet Ertrag.',
      'Kranke oder gestresste Pflanzen toppen.',
      'Autoflower toppen: die kurze Wachstumsphase reicht nicht zur Erholung.',
    ],
  },
  mainlining: {
    label: 'Mainlining (Manifold)',
    short: 'Symmetrisch aufbauen: aus einem Stamm 8 (oder 16) gleich starke Haupttriebe.',
    icon: 'git-fork',
    autoOk: false,
    when: 'Start bei 5–6 Nodien; braucht 2–4 Wochen mehr Wachstum, bevor auf 12/12 umgestellt wird.',
    steps: [
      'Den Haupttrieb über dem 3. Nodium toppen.',
      'Alle Triebe und Blätter unterhalb des 3. Nodiums entfernen – es bleiben nur die zwei Triebe am 3. Nodium (die „Y“-Form, der Verteiler).',
      'Beide Triebe waagerecht nach links und rechts binden (LST).',
      'Wenn jeder Trieb 3–4 neue Nodien hat: jeden über dem 2. Nodium toppen → 4 Haupttriebe. Wieder flach und symmetrisch binden.',
      'Nach 5–7 Tagen Erholung erneut toppen → 8 Haupttriebe. Auf gleiche Länge und Höhe achten.',
      'Auf 12/12 umstellen, wenn die Haupttriebe die Fläche gleichmäßig füllen.',
    ],
    tips: [
      'Ergibt sehr gleichmäßige, große Spitzen – ideal für kleine Zelte und mit einem Netz (ScrOG).',
      'Zwischen den Schnitten immer 5–7 Tage Erholung einplanen.',
      'Lieber symmetrisch als schnell: ungleiche Seiten führen zu ungleichen Blüten.',
    ],
    mistakes: [
      'Zu kurzes Wachstum – der Verteiler ist noch nicht fertig, wenn die Blüte beginnt.',
      'Unteren Wuchs stehen lassen – nimmt den Haupttrieben Kraft.',
      'Bei Autoflowern anwenden – dafür fehlt die Zeit.',
    ],
  },
};

/** Gespeicherte Auswahl prüfen; undefined, wenn nichts gespeichert ist (dann gilt der alte Standard). */
export function normalizeTraining(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  return Object.fromEntries(TRAINING_ORDER.map((m) => [m, raw[m] === true]));
}

/** Standard für Pflanzen ohne gespeicherte Auswahl (wie vor dieser Funktion). */
const LEGACY = { lst: true, topping: true, mainlining: false };

/** Ist die Trainingsmethode für diese Pflanze gewählt? */
export function trainingActive(plant, method) {
  const t = normalizeTraining(plant?.training);
  return t ? t[method] === true : LEGACY[method] === true;
}

/** Gewählte Methoden einer Pflanze in fester Reihenfolge. */
export const activeTraining = (plant) => TRAINING_ORDER.filter((m) => trainingActive(plant, m));

/** Gilt die Aufgabenregel für diese Pflanze? (Regeln ohne `training` immer.) */
export const ruleApplies = (plant, rule) => !rule.training || trainingActive(plant, rule.training);

/** Bietet die Art/Variante Training an? (= es gibt Aufgaben mit Trainingsbezug) */
export const offersTraining = (profile) => (profile?.tasks ?? []).some((t) => t.training);
