import { accessSync, constants } from "node:fs";
import path from "node:path";
import { google } from "googleapis";
import type { AppConfig } from "../config.js";

export function resolveCredentialFile(config: AppConfig): string {
  const keyFile = path.resolve(config.googleServiceAccountKeyFile);
  try {
    accessSync(keyFile, constants.R_OK);
  } catch {
    throw new Error(
      `Google service-account key file is not readable: ${keyFile}`,
    );
  }
  return keyFile;
}

export function createGoogleSheetsClient(config: AppConfig) {
  const auth = new google.auth.GoogleAuth({
    keyFile: resolveCredentialFile(config),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return google.sheets({ version: "v4", auth });
}
