interface CodeLocation {
  path: string;
  line: string;
  column: string;
}

export interface EditorSettings {
  editor: EditorName;
  folder: string;
}

const STORAGE_KEY = "otel-gui.editor";
const PYTHON_FRAME = /File "(?<path>[^"]+)", line (?<line>\d+)/;
const FRAME =
  /(?<path>(?:[A-Za-z]:[\\/]|\/|\.{1,2}\/|[\w@.-]+\/)[^\s():]*\.\w+):(?<line>\d+)(?::(?<column>\d+))?/;
const ABSOLUTE_FRAME =
  /(?:^\s*(?:at (?:async )?)?|\()(?<path>(?:[A-Za-z]:)?[\\/][^():]*\.\w+):(?<line>\d+)(?::(?<column>\d+))?/;
const WEB_ADDRESS = /https?:\/\//;
const ABSOLUTE_PATH = /^(?:\/|[A-Za-z]:)/;

export const EDITORS = {
  vscode: { label: "VS Code", scheme: "vscode" },
  cursor: { label: "Cursor", scheme: "cursor" },
  zed: { label: "Zed", scheme: "zed" },
  idea: { label: "JetBrains", scheme: "idea" },
};

export type EditorName = keyof typeof EDITORS;

export function findLocation(frame: string): CodeLocation | null {
  if (WEB_ADDRESS.test(frame)) return null;
  const local = frame.replace("file://", "");
  const match = PYTHON_FRAME.exec(frame) ?? ABSOLUTE_FRAME.exec(local) ?? FRAME.exec(local);
  const { path, line, column = "1" } = match?.groups ?? {};
  return path && line ? { path, line, column } : null;
}

export function editorUrl({ path, line, column }: CodeLocation, settings: EditorSettings) {
  const { editor, folder } = settings;
  const isAbsolute = ABSOLUTE_PATH.test(path);
  if (!isAbsolute && folder === "") return null;

  const full = (isAbsolute ? path : `${folder.replace(/[\\/]+$/, "")}/${path}`)
    .replaceAll("\\", "/")
    .replace(/^(?!\/)/, "/");
  return editor === "idea"
    ? `idea://open?file=${encodeURIComponent(full)}&line=${line}&column=${column}`
    : `${EDITORS[editor].scheme}://file${encodeURI(full)}:${line}:${column}`;
}

export function readEditorSettings(): EditorSettings {
  try {
    const { editor, folder } = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return {
      editor: Object.hasOwn(EDITORS, editor) ? editor : "vscode",
      folder: typeof folder === "string" ? folder : "",
    };
  } catch {
    return { editor: "vscode", folder: "" };
  }
}

export function writeEditorSettings(settings: EditorSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
