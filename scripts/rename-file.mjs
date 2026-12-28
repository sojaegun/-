// dist-file/index.html → dist-file/ai-3split.html (받는 사람이 알아보기 쉬운 이름)
import { renameSync } from "node:fs";
renameSync("dist-file/index.html", "dist-file/ai-3split.html");
console.log("만든 파일: dist-file/ai-3split.html");
