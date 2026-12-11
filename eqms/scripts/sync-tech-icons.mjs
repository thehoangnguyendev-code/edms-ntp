// Copies the technology logos shown on System Information > Technology Stack from Dashboard Icons
// (https://github.com/homarr-labs/dashboard-icons, Apache-2.0) into the repository, so the screen never calls a CDN.
// Pinned to one commit: change COMMIT to take newer artwork, then run `npm run icons:tech` and look at the screen.
// Logos the library does not have (React Router, Spring, Hibernate, Flyway) and the Java cup stay as their own files.
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const COMMIT = "a3b1928ca23eb004d33577c7473474aeb0d58bef";
const ICONS = {
  // file in src/assets/images/tech : name in the library
  react: "reactjs",
  vite: "vite",
  typescript: "typescript",
  postgresql: "postgresql",
  tomcat: "apache-tomcat",
  redis: "redis",
  minio: "minio",
};

const target = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "assets", "images", "tech");

for (const [file, name] of Object.entries(ICONS)) {
  const url = `https://raw.githubusercontent.com/homarr-labs/dashboard-icons/${COMMIT}/svg/${name}.svg`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const svg = await response.text();
  // The files are shown through <img>, which runs nothing; refuse active or remote content anyway.
  if (!/<svg[\s>]/i.test(svg) || /<script|<foreignObject|\son\w+=|href=["'](https?:|\/\/)/i.test(svg)) {
    throw new Error(`${url}: not a plain SVG`);
  }
  await writeFile(join(target, `${file}.svg`), svg);
  console.log(`${file}.svg <- ${name}`);
}
