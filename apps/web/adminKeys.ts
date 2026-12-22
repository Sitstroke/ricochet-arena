import { powers } from "../../packages/protocol/index.ts";

export type AdminActionId =
  | "power0"
  | "power1"
  | "power2"
  | "power3"
  | "super"
  | "off"
  | "revive"
  | "jump"
  | "gear";

export const adminActions: { id: AdminActionId; label: string }[] = [
  ...powers.map((label, index) => ({
    id: `power${index}` as AdminActionId,
    label,
  })),
  { id: "super", label: "超级坦克" },
  { id: "off", label: "恢复正常" },
  { id: "revive", label: "原地复活" },
  { id: "jump", label: "瞬移" },
  { id: "gear", label: "切换装备" },
];

export type AdminKeys = Record<AdminActionId, string>;

export const defaultAdminKeys: AdminKeys = {
  power0: "Digit1",
  power1: "Digit2",
  power2: "Digit3",
  power3: "Digit4",
  super: "Digit5",
  off: "Digit6",
  revive: "Digit7",
  jump: "Digit8",
  gear: "Digit9",
};

const STORAGE_KEY = "adminKeysArena";

export function loadAdminKeys(): AdminKeys {
  const result = { ...defaultAdminKeys };
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (stored && typeof stored === "object") {
      for (const action of adminActions) {
        const value = (stored as Record<string, unknown>)[action.id];
        if (typeof value === "string" && value) result[action.id] = value;
      }
    }
  } catch {
    // A malformed saved binding falls back to the defaults.
  }
  return result;
}

export function saveAdminKeys(keys: AdminKeys) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Private windows may reject storage; the current session still works.
  }
}

const keyNames: Record<string, string> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "Enter",
  Space: "空格",
  Escape: "Esc",
  Backspace: "退格",
  Delete: "Del",
  Tab: "Tab",
  ShiftLeft: "左Shift",
  ShiftRight: "右Shift",
  ControlLeft: "左Ctrl",
  ControlRight: "右Ctrl",
  AltLeft: "左Alt",
  AltRight: "右Alt",
  F8: "F8",
};

export function keyLabel(code: string): string {
  if (!code) return "未设置";
  if (keyNames[code]) return keyNames[code];
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return "Num" + code.slice(6);
  if (code.startsWith("Key")) return code.slice(3);
  return code;
}

export function actionForKey(
  keys: AdminKeys,
  code: string,
): AdminActionId | undefined {
  return adminActions.find((action) => keys[action.id] === code)?.id;
}

export function adminKeyUsed(
  keys: AdminKeys,
  code: string,
  except?: AdminActionId,
): boolean {
  return adminActions.some(
    (action) => action.id !== except && keys[action.id] === code,
  );
}

export function keyHint(id: AdminActionId, keys: AdminKeys): string {
  return '<kbd class="keyhint">' + keyLabel(keys[id]) + "</kbd>";
}
