import { isAbsolute } from "node:path/posix";

export function serviceTemplate(platform: "darwin" | "linux", directory: string): string {
  if (!isAbsolute(directory) || /[\u0000-\u001f\u007f]/u.test(directory)) {
    throw new Error("Service requires an absolute local installation path.");
  }
  const binary = directory.replace(/\/+$/, "") + "/router-web";
  if (platform === "darwin") {
    const xml = (value: string) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0"><dict>',
      '<key>Label</key><string>com.router-web.agent</string>',
      '<key>ProgramArguments</key><array>',
      "<string>" + xml(binary) + "</string>",
      "<string>serve</string><string>--local-service</string></array>",
      "<key>WorkingDirectory</key><string>" + xml(directory) + "</string>",
      "<key>RunAtLoad</key><true/>",
      "<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>",
      "</dict></plist>\n",
    ].join("\n");
  }
  if (platform !== "linux") throw new Error("Unsupported service platform.");
  const unit = (value: string) => JSON.stringify(value.replaceAll("%", "%%").replaceAll("$", "$$"));
  return [
    "[Unit]", "Description=Router Web local service", "After=network.target", "",
    "[Service]", "Type=simple", "WorkingDirectory=" + unit(directory),
    "ExecStart=" + unit(binary) + " serve --local-service",
    "Restart=on-failure", "RestartSec=3s", "UMask=0077", "",
    "[Install]", "WantedBy=default.target", "",
  ].join("\n");
}
