#!/bin/bash
# macOS. Stage an isolated Expo web copy. Only fixtures, no phone APIs or demo traffic.
# Set CHROMIUM to a local headless shell. The optional arguments are font scale and width.
set -eu
cd "$(dirname "$0")/.."
preview=$(mktemp -d "${TMPDIR:-/tmp}/zimma-web.XXXXXX")
echo "Screenshots in $preview"
cp -R app assets src index.js app.json package*.json tsconfig.json tests/screens.mjs "$preview/"
cd "$preview"
npm install --no-save --legacy-peer-deps --no-audit --no-fund react-native-web@0.21.4 playwright-core@1.66.1
echo 'export default function MapNative(){return null}' > src/MapNative.tsx
echo 'export default function Alarm(){return null}' > src/Alarm.tsx
echo 'export const getItemAsync=async k=>localStorage.getItem(k),setItemAsync=async(k,v)=>localStorage.setItem(k,v),deleteItemAsync=async k=>localStorage.removeItem(k)' > src/Secure.ts
sed -i '' "s|'expo-secure-store'|'./Secure'|g" src/{runtime.tsx,background.ts,device.ts}
sed -i '' "s|'expo-secure-store'|'../src/Secure'|g;s/let data=await disk.read<Saved>()/let data=window.seed/;s/return new Session/return window.s=new Session/" app/_layout.tsx
sed -i '' 's/const \[fix,setFix\]=useState<Fix>()/const [fix,setFix]=useState<Fix>(window.fix)/;s/if(!s.data.access?.\[0\]/if(window.fix)return; if(!s.data.access?.[0]/' src/runtime.tsx
sed -i '' 's/const {fontScale}=useWindowDimensions()/const fontScale=window.scale/g;s/n=ur?Math.round(size\*\.86):size/n=(ur?Math.round(size*.86):size)*Math.min(window.scale,props.maxFontSizeMultiplier??(size>=30?1.35:2))/' src/ui.tsx
sed -i '' 's/useWindowDimensions()/({...useWindowDimensions(),fontScale:window.scale})/g' src/{ui,Emergency,FindThem}.tsx app/index.tsx
sed -i "" "s/Camera.requestCameraPermissionsAsync()/Promise.resolve({granted:false})/;s/if(!active)return/if(true)return/" src/FindThem.tsx
sed -i '' "s|import {Accelerometer,Gyroscope} from 'expo-sensors'|const Accelerometer={isAvailableAsync:async()=>true,requestPermissionsAsync:async()=>({granted:true}),setUpdateInterval:()=>{},addListener:()=>({remove(){}})},Gyroscope={isAvailableAsync:async()=>false}|" src/runtime.tsx
CI=1 EXPO_OFFLINE=1 npx expo export --platform web --output-dir out
node screens.mjs "$@"
