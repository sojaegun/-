import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// `npm run build:file` (mode "file") 은 JS·CSS를 모두 HTML 한 장에 넣어
// 설치 없이 더블클릭으로 열 수 있는 파일을 만듭니다.
export default defineConfig(({ mode }) =>
  mode === "file"
    ? { base: "./", plugins: [viteSingleFile()], build: { outDir: "dist-file" } }
    : { base: "./" },
);
