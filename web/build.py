"""Build a self-contained, relocatable static site. No CDN or API keys."""
from pathlib import Path
import os
import re
import shutil
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED

import markdown
from maps import fines, rock_maps, relief
from compile import physics

WEB=Path(__file__).resolve().parent
ROOT=WEB.parent
MODULES=WEB/'node_modules'
OUT=ROOT/'.build-pages'


def dependencies():
    sources={
        "@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2": "sans.woff2",
        "@fontsource-variable/space-grotesk/LICENSE": "sans-license.txt",
        "@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2": "mono.woff2",
        "@fontsource/ibm-plex-mono/LICENSE": "mono-license.txt",
        "three/build/three.core.min.js": "three.core.min.js",
        "three/build/three.module.min.js": "three.module.min.js",
        "three/examples/jsm/controls/OrbitControls.js": "controls/OrbitControls.js",
        "three/examples/jsm/environments/RoomEnvironment.js": "environments/RoomEnvironment.js",
        "three/examples/jsm/loaders/GLTFLoader.js": "loaders/GLTFLoader.js",
        "three/examples/jsm/utils/BufferGeometryUtils.js": "utils/BufferGeometryUtils.js",
        "three/LICENSE": "three-license.txt",
        "@mujoco/mujoco/mujoco.js": "mujoco.js",
        "@mujoco/mujoco/mujoco.wasm": "mujoco.wasm",
    }
    for source,name in sources.items():
        dest=OUT/'vendor'/name
        dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(MODULES/source,dest)
    shutil.copyfile(WEB/'apache-2.0.txt',OUT/'vendor/mujoco-license.txt')


def version_ui(build):
    """Keep Pages caches from mixing different worker, solver and UI releases."""
    # Local module references include static imports, import(), new URL()
    # for the terrain worker and the two HTML entry points. Vendor paths
    # are independent of this build and can retain the cached WASM runtime.
    local = re.compile(r"""(["'])((?:\./)?[\w-]+\.(?:js|css))\1""")
    for path in [*OUT.glob("*.js"), OUT/"index.html", OUT/"optimizer.html"]:
        src = local.sub(lambda m: f"{m[1]}{m[2]}?v={build}{m[1]}", path.read_text())
        path.write_text(src.replace("@REVISION@",build))


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    shutil.copytree(WEB/'site',OUT)
    shutil.copytree(WEB/'data',OUT,dirs_exist_ok=True)
    shutil.copytree(ROOT/'previews',OUT/'previews')
    dependencies()
    fines(OUT)
    relief(OUT)
    rock_maps(OUT)
    (OUT/'flight.xml').write_text(physics(ROOT))
    shutil.copyfile(ROOT/'glb/moonfall.glb',OUT/'moonfall.glb')
    subprocess.run([MODULES/'.bin/gltfpack','-i',OUT/'moonfall.glb','-o',OUT/'lite.glb',
                    '-kn','-ke','-sp','-si','0.12','-se','0.01','-vp','16','-vn','12'],check=True)
    subprocess.run([MODULES/'.bin/gltfpack','-i',OUT/'moonfall.glb','-o',OUT/'flight.glb',
                    '-sp','-si','0.30','-se','0.008','-vp','16','-vn','12'],check=True)
    for name,folders in [('ros2',['ros2']),('usd',['usd']),('mujoco',['mujoco','ros2/moonfall_description/meshes'])]:
        with ZipFile(OUT/(name+'.zip'),'w',compression=ZIP_DEFLATED) as z:
            for folder in folders:
                for file in sorted((ROOT/folder).rglob('*')):
                    if file.is_file() and '__pycache__' not in file.parts:
                        z.write(file,file.relative_to(ROOT))
            for doc in ['LICENSE','NOTICE.md','README.md']:
                z.write(ROOT/doc,doc)
    for name in ['NOTICE.md','LICENSE']:
        shutil.copyfile(ROOT/name, OUT/name)
    sha=os.getenv('GITHUB_SHA','local')
    html=markdown.markdown((ROOT/'README.md').read_text(),extensions=['tables','fenced_code'])
    html=html.replace('https://pastord.github.io/moonfall-drone-models/', './')
    index=OUT/'index.html'
    index.write_text(index.read_text().replace('@BUILD@',sha[:7]).replace('@DOCS@',html))
    version_ui(sha[:12])
    (OUT/'.nojekyll').touch()
    print('Built',OUT)


if __name__=='__main__':
    main()
