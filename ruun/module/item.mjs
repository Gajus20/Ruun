import { t } from "./config.mjs";

export default class RuunItem extends Item {
  /** Prüft Voraussetzungen beim Ausrüsten. Gibt eine Warnung zurück oder null. */
  _checkEquip() {
    const actor = this.parent;
    if (!actor || actor.documentName !== "Actor") return null;
    const sys = this.system;
    const strong = actor.system.attributes.kk.eff > 12 && actor.system.attributes.ko.eff > 12;
    if (["armor", "shield"].includes(this.type) && sys.requiresStrength && !strong) return t("RUUN.Warn.needStrength");
    const armor = this.type === "armor" ? this : actor.items.find(i => i.type === "armor" && i.system.equipped);
    const shield = this.type === "shield" ? this : actor.items.find(i => i.type === "shield" && i.system.equipped);
    if (armor?.system.category === "light" && shield && shield.system.category !== "light") return t("RUUN.Warn.lightArmorShield");
    return null;
  }

  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if (allowed === false) return false;
    // Änderungen an Zauber-Eigenschaften durch Spieler müssen erneut vom SL genehmigt werden
    if (this.type === "spell" && !game.user.isGM && foundry.utils.getProperty(changes, "system.traits")
      && foundry.utils.getProperty(changes, "system.approved") === undefined) {
      foundry.utils.setProperty(changes, "system.approved", false);
    }
    if (foundry.utils.getProperty(changes, "system.equipped") === true) {
      const problem = this._checkEquip();
      if (problem) {
        ui.notifications.warn(problem);
        return false;
      }
    }
  }

  /** Es kann nur eine Rüstung und ein Schild gleichzeitig getragen werden. */
  _onUpdate(changes, options, userId) {
    super._onUpdate(changes, options, userId);
    if (userId !== game.user.id || !this.parent) return;
    if (foundry.utils.getProperty(changes, "system.equipped") === true && ["armor", "shield"].includes(this.type)) {
      const others = this.parent.items.filter(i => i.type === this.type && i.id !== this.id && i.system.equipped);
      if (others.length) this.parent.updateEmbeddedDocuments("Item", others.map(i => ({ _id: i.id, "system.equipped": false })));
    }
    if (foundry.utils.getProperty(changes, "system.equipped") === true && this.type === "weapon" && this.system.twoHanded) {
      if (this.parent.items.some(i => i.type === "shield" && i.system.equipped)) ui.notifications.warn(t("RUUN.Warn.twoHandedShield"));
    }
  }
}
