import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

window.HastaNativePush = {
  isNative: Capacitor.isNativePlatform(),
  async register() {
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive !== "granted") {
      permission = await PushNotifications.requestPermissions();
    }
    if (permission.receive !== "granted") {
      throw new Error("Autorisation de notification refusée sur cet appareil.");
    }

    return await new Promise(async (resolve, reject) => {
      let settled = false;
      const finish = (callback, value) => {
        if (settled) return;
        settled = true;
        callback(value);
      };
      await PushNotifications.addListener("registration", token => {
        finish(resolve, token.value);
      });
      await PushNotifications.addListener("registrationError", error => {
        finish(reject, new Error(error?.error || "Échec de l'inscription Firebase native."));
      });
      try {
        await PushNotifications.register();
      } catch (error) {
        finish(reject, error);
      }
    });
  },
  onReceived(callback) {
    return PushNotifications.addListener("pushNotificationReceived", callback);
  }
};
