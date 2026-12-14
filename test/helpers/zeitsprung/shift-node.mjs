/* Zeitsprung, Teil Test-Prozess: verschiebt die Uhr des Node-Prozesses um BL_SHIFT_DAYS Tage (Aufruf über NODE_OPTIONS, siehe LIESMICH.md).
   Nur Diagnose. Wird von keinem Test und keinem Build geladen. */
const off = Number(process.env.BL_SHIFT_DAYS || 0) * 864e5;
if (off) {
  const RD = Date;
  function SD(...a) {
    if (!new.target) return new RD(RD.now() + off).toString();
    return a.length ? new RD(...a) : new RD(RD.now() + off);
  }
  Object.setPrototypeOf(SD, RD);
  SD.prototype = RD.prototype;
  SD.now = () => RD.now() + off;
  globalThis.Date = SD;
}
