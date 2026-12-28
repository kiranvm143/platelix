#!/bin/sh
# Start a new app: sh scripts/new.sh NAME
set -eu
cd "$(dirname "$0")/.."
name=${1:-}
case "$name" in ""|[!a-z]*|*[!a-z0-9_]*) echo "Use a name of lowercase letters, digits and _, starting with a letter." >&2; exit 1;; esac
dir="examples/$name"
[ ! -e "$dir" ] || { echo "$dir already exists." >&2; exit 1; }
mkdir -p "$dir"
sed "s/\"todo\"/\"$name\"/; s/todo\.root/$name.root/; s|^///.*|/// The $name app.|" examples/todo/package.blood > "$dir/package.blood"
sed "s/^namespace todo/namespace $name/" examples/todo/exports.blood > "$dir/exports.blood"
sed "s/<title>.*<\/title>/<title>$name<\/title>/; s/todo\.wasm/$name.wasm/" examples/todo/index.html > "$dir/index.html"
cat > "$dir/$name.blood" <<APP
namespace $name

pub struct State {
    pub count: platelets.Signal<u64>
}

pub fn init(mut cx: platelets.Cx) -> State {
    State { count: cx.signal(0) }
}

pub fn app(mut v: platelets.View<State>) {
    v.section { v =>
        v.class("todo")
        v.h1 { v => v.text("$name") }
        v.button { v =>
            v.on_click { s, cx => cx.update(mut s.count) { n => n += 1 } }
            v.show { s, r => "Clicked \${r.get(s.count)} times" }
        }
    }
}
APP
sed "s#\]#, \"examples/$name\"]#" workspace.blood > workspace.tmp && mv workspace.tmp workspace.blood
echo "Made $dir. Next:"
echo "  sh scripts/build.sh $name && node scripts/serve.mjs $name"
