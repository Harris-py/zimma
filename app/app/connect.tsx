import {Redirect} from 'expo-router'
// zimma://connect is answered in _layout.tsx. The router only needs a place to land.
export default function Connect(){return <Redirect href="/"/>}
