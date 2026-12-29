import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.thrddqno.motomate",
  appName: "Moto Mate",
  webDir: "dist",
  backgroundColor: "#14120F",
  plugins: {
    CapacitorSQLite: { androidIsEncryption: false },
    LocalNotifications: { smallIcon: "ic_stat_wrench", iconColor: "#FFB81C" },
  },
};
export default config;
