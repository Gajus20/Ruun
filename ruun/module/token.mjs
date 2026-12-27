/** Token-Balken für LP und MP zeigen temporäre Punkte (z. B. Drachenblut) mit an. */
export default class RuunTokenDocument extends TokenDocument {
  getBarAttribute(barName, options = {}) {
    const data = super.getBarAttribute(barName, options);
    if (!data || data.type !== "bar" || !["lp", "mp"].includes(data.attribute)) return data;
    const temp = this.actor?.system?.[data.attribute]?.temp ?? 0;
    return temp > 0 ? { ...data, value: data.value + temp, max: data.max + temp } : data;
  }
}
