#!/bin/zsh
# Compila ADA.app. Con «instalar» la copia a ~/Applications y la reabre,
# salvo que haya sesiones vivas dentro de ADA (cerrarla las cortaría). «instalar forzar» lo hace igual.
# El identificador interno sigue siendo cl.cabina.app: ahí macOS guarda los permisos ya dados.
set -e
cd "${0:A:h}"
swift build -c release 2>&1 | grep -E "error|warning: var|Compiling|Build complete" | grep -v "^\[" | tail -20
APP=build/ADA.app
rm -rf $APP build/Cabina.app
mkdir -p $APP/Contents/MacOS $APP/Contents/Resources
cp .build/release/ADA $APP/Contents/MacOS/ADA
cp Info.plist $APP/Contents/
cp recursos/ADA.icns $APP/Contents/Resources/
cp -R recursos/emblemas $APP/Contents/Resources/
codesign --force --sign - --identifier cl.cabina.app $APP
if [[ "$1" == "instalar" ]]; then
  if pid=$(ps -axo pid=,comm= | awk '$2 ~ /MacOS\/(ADA|Cabina)$/ {print $1}'); [[ -n $pid ]]; then
    vivas=$(pgrep -P $pid | wc -l | tr -d ' ')
    if [[ $vivas -gt 0 && "$2" != "forzar" ]]; then
      echo "ADA tiene $vivas sesiones vivas; no la reinicio. Ciérralas o usa: ./construir.sh instalar forzar"
      exit 2
    fi
    kill $pid; sleep 0.8
  fi
  rm -rf ~/Applications/ADA.app ~/Applications/Cabina.app
  cp -R $APP ~/Applications/
  open ~/Applications/ADA.app
fi
echo "listo: $APP"
