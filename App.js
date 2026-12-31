import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  SafeAreaView, View, Text, ScrollView, TouchableOpacity, TextInput,
  StyleSheet, StatusBar, Alert, Platform, ActivityIndicator
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import * as Sharing from "expo-sharing";
import { loadState, saveState } from "./src/storage";
import { initialFeed, initialClubs, initialChallenges, sports, leaderboard } from "./src/data";

const GOLD = "#E8BD58";
const BG = "#080A0D";
const PANEL = "#12161C";
const MUTED = "#89919D";
const kmBetween = (a, b) => {
  const R = 6371, rad = x => x * Math.PI / 180;
  const dLat = rad(b.latitude - a.latitude), dLon = rad(b.longitude - a.longitude);
  const lat1 = rad(a.latitude), lat2 = rad(b.latitude);
  const h = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const fmt = s => `${String(Math.floor(s/60)).padStart(2,"0")}:${String(s%60).padStart(2,"0")}`;
const dateKey = d => new Date(d).toISOString().slice(0,10);
const defaultState = {
  profile: { name: "PACE X Athlete", bio: "Moving at my own pace.", handle: "@paceathlete", followers: 12, following: [] },
  activities: [], feed: initialFeed, clubs: initialClubs, challenges: initialChallenges,
  notifications: [{ id:"n1", text:"Welcome to PACE X. Your next adventure starts here.", read:false }],
  records: { longestKm: 0, fastestPace: null, activeDays: 0 },
  settings: { privateProfile: false, hideRoutes: true, notifications: true },
  activeTab: "Home"
};

function Button({ title, onPress, kind="primary", small=false, disabled=false }) {
  return <TouchableOpacity disabled={disabled} onPress={onPress} style={[styles.button, kind==="secondary" && styles.secondaryButton, kind==="ghost" && styles.ghostButton, small && styles.smallButton, disabled && {opacity:.45}]}>
    <Text style={[styles.buttonText, kind!=="primary" && {color:kind==="secondary"?GOLD:"#D7DCE3"}]}>{title}</Text>
  </TouchableOpacity>;
}
function Card({ children, style }) { return <View style={[styles.card, style]}>{children}</View>; }
function Section({ title, right, children }) { return <View style={{marginTop:22}}><View style={styles.sectionHead}><Text style={styles.sectionTitle}>{title}</Text>{right}</View>{children}</View>; }
function Stat({ label, value }) { return <View style={styles.stat}><Text style={styles.statValue}>{value}</Text><Text style={styles.muted}>{label}</Text></View>; }
function Pill({ text, active=false, onPress }) { return <TouchableOpacity onPress={onPress} style={[styles.pill,active&&styles.pillActive]}><Text style={[styles.pillText,active&&{color:BG}]}>{text}</Text></TouchableOpacity>; }

export default function App() {
  const [state, setState] = useState(defaultState);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("Home");
  const [sport, setSport] = useState("Running");
  const [tracking, setTracking] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [distance, setDistance] = useState(0);
  const [route, setRoute] = useState([]);
  const [busy, setBusy] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profileBio, setProfileBio] = useState("");
  const [chatText, setChatText] = useState("");
  const [messages, setMessages] = useState([{id:"m1",from:"PACE X Guide",text:"Welcome! Group chat is a local demo until online accounts are connected.",time:"Now"}]);
  const watchRef = useRef(null);
  const startedAt = useRef(null);
  const lastTick = useRef(Date.now());

  useEffect(() => {
    (async () => {
      const saved = await loadState();
      if (saved) setState({...defaultState,...saved});
      setReady(true);
    })();
  }, []);
  useEffect(() => { if (ready) saveState(state); }, [state, ready]);
  useEffect(() => {
    if (!tracking) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now()-startedAt.current)/1000)), 1000);
    return () => clearInterval(timer);
  }, [tracking]);

  const totalKm = useMemo(() => state.activities.reduce((s,a)=>s+(a.km||0),0), [state.activities]);
  const streak = useMemo(() => {
    const days = [...new Set(state.activities.map(a=>dateKey(a.date)))].sort().reverse();
    if (!days.length) return 0;
    let count=0, cursor=new Date(); cursor.setHours(0,0,0,0);
    const today=dateKey(cursor), yesterday=dateKey(new Date(cursor.getTime()-86400000));
    if (days[0]!==today && days[0]!==yesterday) return 0;
    let expected=days[0]===today?cursor:new Date(cursor.getTime()-86400000);
    for (const d of days) {
      if (d===dateKey(expected)) { count++; expected=new Date(expected.getTime()-86400000); }
      else break;
    }
    return count;
  }, [state.activities]);

  const update = patch => setState(s=>({...s,...patch}));
  const notify = text => update({notifications:[{id:String(Date.now()),text,read:false},...state.notifications]});
  const toggleLike = id => update({feed:state.feed.map(p=>p.id===id?{...p,liked:!p.liked,likes:p.likes+(p.liked?-1:1)}:p)});
  const toggleFollow = id => {
    const following = state.profile.following.includes(id) ? state.profile.following.filter(x=>x!==id) : [...state.profile.following,id];
    update({profile:{...state.profile,following}});
  };
  const saveProfile = () => {
    update({profile:{...state.profile,name:profileName.trim()||state.profile.name,bio:profileBio.trim()||state.profile.bio}});
    notify("Your profile was updated.");
    Alert.alert("Profile saved","Your profile details were saved on this device.");
  };

  async function startTracking() {
    if (!["Running","Walking","Cycling","Hiking"].includes(sport)) {
      Alert.alert("GPS tracking", `${sport} can be logged manually. GPS route tracking is best for outdoor activities.`);
      return;
    }
    setBusy(true);
    try {
      const {status}=await Location.requestForegroundPermissionsAsync();
      if (status!=="granted") { Alert.alert("Location permission","Allow location access to record your route."); return; }
      const current=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
      const first={latitude:current.coords.latitude,longitude:current.coords.longitude};
      setRoute([first]); setDistance(0); setElapsed(0); startedAt.current=Date.now(); setTracking(true);
      watchRef.current=await Location.watchPositionAsync({accuracy:Location.Accuracy.Highest,timeInterval:3000,distanceInterval:5}, loc=>{
        const next={latitude:loc.coords.latitude,longitude:loc.coords.longitude};
        setRoute(prev=>{
          if (!prev.length) return [next];
          const add=kmBetween(prev[prev.length-1],next);
          if (add>0.002 && add<0.2) setDistance(d=>d+add);
          return [...prev,next];
        });
      });
    } catch (e) { Alert.alert("GPS unavailable","PACE X could not start location tracking. Check location settings and try again."); }
    finally { setBusy(false); }
  }
  async function stopTracking() {
    if (watchRef.current) { watchRef.current.remove(); watchRef.current=null; }
    setTracking(false);
    if (distance<0.01) { Alert.alert("Activity not saved","Record a little more distance before saving this GPS activity."); return; }
    const activity={id:String(Date.now()),sport,km:Number(distance.toFixed(2)),date:new Date().toISOString(),seconds:elapsed,route:state.settings.hideRoutes?[]:route};
    const activities=[activity,...state.activities];
    update({activities,records:{...state.records,longestKm:Math.max(state.records.longestKm,distance)}});
    notify(`Activity saved: ${distance.toFixed(2)} km ${sport.toLowerCase()}.`);
    setRoute([]); setDistance(0); setElapsed(0);
    Alert.alert("Activity saved","Your activity is now in your history.");
  }
  function manualActivity() {
    Alert.alert("Manual activity","For the next release, connect a form to record indoor sport duration and distance. GPS route tracking is not appropriate for every sport.");
  }
  async function shareActivity(activity) {
    const text=`PACE X • ${activity.sport}\n${activity.km.toFixed(2)} km • ${fmt(activity.seconds||0)}\nKeep moving at your own pace.`;
    try {
      if (await Sharing.isAvailableAsync()) {
        // Expo Sharing shares files; use native share sheet fallback through alert in this starter.
        Alert.alert("Share activity",text,[{text:"Close"}]);
      } else Alert.alert("Activity card",text);
    } catch { Alert.alert("Activity card",text); }
  }
  async function enableNotifications() {
    const {status}=await Notifications.requestPermissionsAsync();
    if (status==="granted") { update({settings:{...state.settings,notifications:true}}); Alert.alert("Notifications enabled","PACE X can now send supported notifications."); }
    else Alert.alert("Notifications not enabled","You can change this in your device settings.");
  }
  function sendMessage() {
    if (!chatText.trim()) return;
    setMessages(m=>[...m,{id:String(Date.now()),from:state.profile.name,text:chatText.trim(),time:"Now"}]);
    setChatText("");
  }

  if (!ready) return <SafeAreaView style={styles.safe}><ActivityIndicator color={GOLD} size="large"/></SafeAreaView>;

  const Header = () => <View style={styles.header}>
    <View><Text style={styles.brand}>PACE <Text style={{color:GOLD}}>X</Text></Text><Text style={styles.eyebrow}>MOVE • DISCOVER • CONNECT</Text></View>
    <TouchableOpacity onPress={()=>setTab("Notifications")} style={styles.bell}><Text style={{fontSize:18}}>♧</Text><View style={styles.dot}/></TouchableOpacity>
  </View>;

  const Home = () => <ScrollView contentContainerStyle={styles.content}>
    <Header/>
    <Text style={styles.greeting}>Good day, {state.profile.name.split(" ")[0]}.</Text>
    <Text style={styles.subheading}>Every activity is progress. Move at your own pace.</Text>
    <Card style={styles.hero}>
      <Text style={styles.goldLabel}>YOUR PACE X OVERVIEW</Text>
      <Text style={styles.heroNumber}>{totalKm.toFixed(1)} <Text style={styles.heroUnit}>KM</Text></Text>
      <Text style={styles.muted}>Total recorded distance</Text>
      <View style={styles.statsRow}><Stat label="Activities" value={state.activities.length}/><Stat label="Streak" value={`${streak} days`}/><Stat label="Following" value={state.profile.following.length}/></View>
      <Button title="＋  Record activity" onPress={()=>setTab("Record")}/>
    </Card>
    <Section title="Your achievements">
      <View style={styles.medalRow}>
        {["🥉","🥈","🥇","🏅"].map((m,i)=><View key={i} style={styles.medal}><Text style={{fontSize:25}}>{m}</Text><Text style={styles.medalText}>{["Starter","Silver","Gold","Explorer"][i]}</Text></View>)}
      </View>
      <Text style={styles.tiny}>Medal artwork is a preview; verified award rules and online leaderboards need the shared backend.</Text>
    </Section>
    <Section title="Community feed" right={<TouchableOpacity onPress={()=>setTab("Community")}><Text style={styles.goldText}>See all →</Text></TouchableOpacity>}>
      {state.feed.slice(0,3).map(post=><Card key={post.id}>
        <View style={styles.postHead}><View style={styles.avatar}><Text style={styles.avatarText}>{post.name[0]}</Text></View><View style={{flex:1}}><Text style={styles.postName}>{post.name}</Text><Text style={styles.muted}>{post.handle} · {post.ago}</Text></View><Text style={styles.tag}>{post.sport}</Text></View>
        <Text style={styles.postCaption}>{post.caption}</Text><Text style={styles.postMetric}>{post.distance} km  ·  {post.time}</Text>
        <View style={styles.actionRow}><TouchableOpacity onPress={()=>toggleLike(post.id)}><Text style={styles.actionText}>{post.liked?"♥":"♡"} {post.likes}</Text></TouchableOpacity><Text style={styles.muted}>♡ Comment</Text></View>
      </Card>)}
    </Section>
    <Section title="Upcoming challenges">
      {state.challenges.map(ch=><Card key={ch.id}><Text style={styles.cardTitle}>{ch.title}</Text><Text style={styles.muted}>{ch.detail}</Text><View style={styles.progressTrack}><View style={[styles.progressFill,{width:`${Math.min(100,ch.progress/ch.goal*100)}%`}]}/></View><Text style={styles.tiny}>{ch.progress} / {ch.goal} · Reward: {ch.reward}</Text></Card>)}
    </Section>
  </ScrollView>;

  const Explore = () => <ScrollView contentContainerStyle={styles.content}>
    <Header/><Text style={styles.pageTitle}>Explore</Text><Text style={styles.subheading}>Find routes, events and people to move with.</Text>
    <Section title="Nearby conditions"><Card><Text style={styles.cardTitle}>☀  Weather connection</Text><Text style={styles.muted}>Connect a weather provider to show live conditions, heat and rain alerts for your area.</Text><Text style={styles.goldText}>Weather API not connected yet</Text></Card></Section>
    <Section title="Discover routes"><Card><Text style={styles.cardTitle}>Route discovery map</Text><Text style={styles.muted}>Your current location is only requested when you start GPS recording. Nearby public routes need a map and route-data service.</Text><Button title="Open GPS recorder" onPress={()=>setTab("Record")}/></Card></Section>
    <Section title="Clubs and teams">
      {state.clubs.map(c=><Card key={c.id}><View style={styles.rowBetween}><View style={{flex:1}}><Text style={styles.cardTitle}>{c.name}</Text><Text style={styles.muted}>{c.sport} · {c.members} members</Text></View><Button small kind={c.joined?"secondary":"primary"} title={c.joined?"Joined":"Join"} onPress={()=>{update({clubs:state.clubs.map(x=>x.id===c.id?{...x,joined:!x.joined}:x)});notify(c.joined?"You left a club.":"You joined "+c.name);}}/></View><Text style={styles.bodyText}>{c.description}</Text></Card>)}
    </Section>
    <Section title="Community events"><Card><Text style={styles.cardTitle}>Weekend community run</Text><Text style={styles.muted}>Community event preview · RSVP and live event hosting need online services.</Text><Button title="Interested" kind="secondary" onPress={()=>Alert.alert("Event saved","This event was added to your local interests.")}/></Card></Section>
    <Section title="Monthly challenges">
      {state.challenges.map(ch=><Card key={ch.id}><Text style={styles.cardTitle}>{ch.title}</Text><Text style={styles.muted}>{ch.detail}</Text><View style={styles.progressTrack}><View style={[styles.progressFill,{width:`${Math.min(100,ch.progress/ch.goal*100)}%`}]}/></View></Card>)}
    </Section>
  </ScrollView>;

  const Record = () => <ScrollView contentContainerStyle={styles.content}>
    <Header/><Text style={styles.pageTitle}>Record activity</Text><Text style={styles.subheading}>Choose a sport, then start when you're ready.</Text>
    <Section title="Choose sport"><View style={styles.pillWrap}>{sports.map(s=><Pill key={s} text={s} active={sport===s} onPress={()=>setSport(s)}/>)}</View></Section>
    <Card style={{marginTop:18}}>
      <Text style={styles.goldLabel}>{tracking?"RECORDING IN PROGRESS":"GPS SESSION"}</Text>
      <Text style={styles.heroNumber}>{distance.toFixed(2)} <Text style={styles.heroUnit}>KM</Text></Text>
      <View style={styles.statsRow}><Stat label="Duration" value={fmt(elapsed)}/><Stat label="Pace" value={distance>0?`${(elapsed/60/distance).toFixed(1)} min/km`:"--"}/><Stat label="Miles" value={(distance*0.621371).toFixed(2)}/></View>
      {tracking?<Button title="■  Finish and save" onPress={stopTracking}/>:<Button title={busy?"Getting GPS…":"●  Start GPS tracking"} onPress={startTracking} disabled={busy}/>}
      {!tracking&&<Button title="Log indoor / non-GPS sport" kind="secondary" onPress={manualActivity}/>}
      <Text style={styles.tiny}>Use GPS only for outdoor activities. Stop recording when finished. Follow local safety rules and take breaks when needed.</Text>
    </Card>
    {route.length>1&&<Section title="Your live route"><MapView style={styles.map} initialRegion={{latitude:route[0].latitude,longitude:route[0].longitude,latitudeDelta:.012,longitudeDelta:.012}}><Polyline coordinates={route} strokeColor={GOLD} strokeWidth={4}/><Marker coordinate={route[route.length-1]} title="Current position"/></MapView></Section>}
    <Section title="Recent activities">
      {state.activities.length===0?<Card><Text style={styles.muted}>Your saved activities will appear here.</Text></Card>:state.activities.slice(0,8).map(a=><Card key={a.id}><View style={styles.rowBetween}><View><Text style={styles.cardTitle}>{a.sport}</Text><Text style={styles.muted}>{new Date(a.date).toLocaleDateString()}</Text></View><Text style={styles.postMetric}>{a.km.toFixed(2)} km</Text></View><Text style={styles.muted}>{fmt(a.seconds||0)} duration</Text></Card>)}
    </Section>
  </ScrollView>;

  const Community = () => <ScrollView contentContainerStyle={styles.content}>
    <Header/><Text style={styles.pageTitle}>Community</Text><Text style={styles.subheading}>Connect with athletes and celebrate progress.</Text>
    <Section title="Leaderboard">
      {leaderboard.map((u,i)=><Card key={u.name}><View style={styles.rowBetween}><View style={styles.row}><Text style={styles.rank}>{i+1}</Text><View><Text style={styles.cardTitle}>{u.name}</Text><Text style={styles.muted}>{u.label}</Text></View></View><Text style={styles.goldText}>{u.points} pts</Text></View></Card>)}
      <Text style={styles.tiny}>Sample leaderboard only. Real global rankings need verified server-side activity records.</Text>
    </Section>
    <Section title="People to follow">
      {state.feed.map(p=><Card key={p.id}><View style={styles.rowBetween}><View style={styles.row}><View style={styles.avatar}><Text style={styles.avatarText}>{p.name[0]}</Text></View><View><Text style={styles.cardTitle}>{p.name}</Text><Text style={styles.muted}>{p.handle}</Text></View></View><Button small kind={state.profile.following.includes(p.id)?"secondary":"primary"} title={state.profile.following.includes(p.id)?"Following":"Follow"} onPress={()=>toggleFollow(p.id)}/></View></Card>)}
    </Section>
    <Section title="Activity feed">
      {state.feed.map(p=><Card key={p.id}><View style={styles.postHead}><View style={styles.avatar}><Text style={styles.avatarText}>{p.name[0]}</Text></View><View style={{flex:1}}><Text style={styles.postName}>{p.name}</Text><Text style={styles.muted}>{p.location} · {p.ago}</Text></View></View><Text style={styles.postCaption}>{p.caption}</Text><Text style={styles.postMetric}>{p.distance} km · {p.time}</Text><View style={styles.actionRow}><TouchableOpacity onPress={()=>toggleLike(p.id)}><Text style={styles.actionText}>{p.liked?"♥":"♡"} {p.likes} Like</Text></TouchableOpacity><TouchableOpacity onPress={()=>Alert.alert("Comments","Comments will sync after the community backend is connected.")}><Text style={styles.actionText}>Comment</Text></TouchableOpacity></View></Card>)}
    </Section>
    <Section title="Group chat preview">
      <Card>
        {messages.map(m=><View key={m.id} style={{marginBottom:10}}><Text style={styles.goldText}>{m.from} · {m.time}</Text><Text style={styles.bodyText}>{m.text}</Text></View>)}
        <TextInput value={chatText} onChangeText={setChatText} placeholder="Write a message…" placeholderTextColor={MUTED} style={styles.input}/>
        <Button title="Send local message" onPress={sendMessage}/>
        <Text style={styles.tiny}>Messages are stored only in this running app session in this prototype.</Text>
      </Card>
    </Section>
  </ScrollView>;

  const Profile = () => <ScrollView contentContainerStyle={styles.content}>
    <Header/><Text style={styles.pageTitle}>Your profile</Text>
    <Card style={{alignItems:"center",paddingVertical:25}}>
      <View style={[styles.avatar,{width:76,height:76,borderRadius:38}]}><Text style={{fontSize:28,color:GOLD}}>{state.profile.name[0]}</Text></View>
      <Text style={[styles.cardTitle,{fontSize:21,marginTop:12}]}>{state.profile.name}</Text><Text style={styles.muted}>{state.profile.handle}</Text><Text style={[styles.bodyText,{textAlign:"center"}]}>{state.profile.bio}</Text>
      <View style={styles.statsRow}><Stat label="Followers" value={state.profile.followers}/><Stat label="Following" value={state.profile.following.length}/><Stat label="Activities" value={state.activities.length}/></View>
    </Card>
    <Section title="Edit profile"><Card>
      <Text style={styles.label}>Display name</Text><TextInput value={profileName} onChangeText={setProfileName} placeholder={state.profile.name} placeholderTextColor={MUTED} style={styles.input}/>
      <Text style={styles.label}>Bio</Text><TextInput value={profileBio} onChangeText={setProfileBio} placeholder={state.profile.bio} placeholderTextColor={MUTED} style={styles.input}/>
      <Button title="Save profile" onPress={saveProfile}/>
    </Card></Section>
    <Section title="Personal records"><Card><View style={styles.statsRow}><Stat label="Longest activity" value={`${state.records.longestKm.toFixed(2)} km`}/><Stat label="Total distance" value={`${totalKm.toFixed(1)} km`}/><Stat label="Current streak" value={`${streak} days`}/></View></Card></Section>
    <Section title="Medal cabinet"><View style={styles.medalRow}>{["🥉","🥈","🥇","🏆","🧭","🔥"].map((m,i)=><View key={i} style={styles.medal}><Text style={{fontSize:25}}>{m}</Text><Text style={styles.medalText}>{["Starter","Silver","Gold","Champion","Explorer","Streak"][i]}</Text></View>)}</View></Section>
    <Section title="Privacy and settings"><Card>
      <View style={styles.settingRow}><View style={{flex:1}}><Text style={styles.cardTitle}>Private profile</Text><Text style={styles.muted}>Local preference preview</Text></View><Button small kind="secondary" title={state.settings.privateProfile?"ON":"OFF"} onPress={()=>update({settings:{...state.settings,privateProfile:!state.settings.privateProfile}})}/></View>
      <View style={styles.settingRow}><View style={{flex:1}}><Text style={styles.cardTitle}>Hide GPS routes</Text><Text style={styles.muted}>Keep recorded routes out of shared activity previews</Text></View><Button small kind="secondary" title={state.settings.hideRoutes?"ON":"OFF"} onPress={()=>update({settings:{...state.settings,hideRoutes:!state.settings.hideRoutes}})}/></View>
      <Button title="Enable device notifications" kind="secondary" onPress={enableNotifications}/>
      <Button title="Clear local app data" kind="ghost" onPress={()=>Alert.alert("Clear app data?","This removes locally saved profile and activities from this device.",[{text:"Cancel",style:"cancel"},{text:"Clear",style:"destructive",onPress:async()=>{await saveState(defaultState);setState(defaultState);}}])}/>
    </Card></Section>
    <Section title="Connected services"><Card><Text style={styles.cardTitle}>Smartwatch and health sync</Text><Text style={styles.muted}>Apple Health, Health Connect and watch integrations need platform-specific permissions and native integration in a later release.</Text></Card></Section>
  </ScrollView>;

  const NotificationsScreen = () => <ScrollView contentContainerStyle={styles.content}><Header/><Text style={styles.pageTitle}>Notifications</Text>{state.notifications.map(n=><Card key={n.id}><Text style={styles.bodyText}>{n.text}</Text><Text style={styles.tiny}>{n.read?"Read":"New"}</Text></Card>)}<Button title="Mark all as read" kind="secondary" onPress={()=>update({notifications:state.notifications.map(n=>({...n,read:true}))})}/></ScrollView>;

  const screens = {Home,Explore,Record,Community,Profile,Notifications:NotificationsScreen};
  const Screen = screens[tab] || Home;
  const nav = [{id:"Home",icon:"⌂"},{id:"Explore",icon:"⌖"},{id:"Record",icon:"＋"},{id:"Community",icon:"◎"},{id:"Profile",icon:"◉"}];

  return <SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor={BG}/>
    <View style={{flex:1}}><Screen/></View>
    {tab!=="Notifications"&&<View style={styles.nav}>{nav.map(n=><TouchableOpacity key={n.id} onPress={()=>setTab(n.id)} style={styles.navItem}><Text style={[styles.navIcon,tab===n.id&&{color:GOLD}]}>{n.icon}</Text><Text style={[styles.navText,tab===n.id&&{color:GOLD}]}>{n.id}</Text></TouchableOpacity>)}</View>}
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:BG},content:{paddingHorizontal:18,paddingTop:10,paddingBottom:28},
  header:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:24},
  brand:{fontSize:24,fontWeight:"900",letterSpacing:2,color:"#F4F6F8"},eyebrow:{fontSize:8,letterSpacing:2,color:MUTED,marginTop:2},
  bell:{width:40,height:40,borderRadius:20,backgroundColor:PANEL,alignItems:"center",justifyContent:"center"},dot:{position:"absolute",right:9,top:8,width:6,height:6,borderRadius:3,backgroundColor:GOLD},
  greeting:{fontSize:25,fontWeight:"800",color:"#F5F6F8"},subheading:{fontSize:13,color:MUTED,marginTop:6,lineHeight:19},pageTitle:{fontSize:29,fontWeight:"900",color:"#F5F6F8",marginBottom:5},
  hero:{borderColor:"#4B3D20",backgroundColor:"#17150F"},goldLabel:{fontSize:10,fontWeight:"800",letterSpacing:2,color:GOLD},heroNumber:{fontSize:48,fontWeight:"900",color:"#F8F8F6",marginTop:10},heroUnit:{fontSize:15,color:GOLD},
  card:{backgroundColor:PANEL,borderColor:"#222A34",borderWidth:1,borderRadius:18,padding:15,marginTop:10},
  sectionHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},sectionTitle:{fontSize:17,fontWeight:"800",color:"#F2F4F6"},
  statsRow:{flexDirection:"row",justifyContent:"space-between",marginVertical:18},stat:{flex:1},statValue:{fontSize:16,fontWeight:"800",color:"#F4F5F6"},muted:{fontSize:11,color:MUTED,marginTop:4},
  button:{backgroundColor:GOLD,borderRadius:12,paddingVertical:13,paddingHorizontal:16,alignItems:"center",marginTop:12},secondaryButton:{backgroundColor:"#25251F",borderWidth:1,borderColor:"#67552A"},ghostButton:{backgroundColor:"transparent"},buttonText:{color:BG,fontWeight:"900",fontSize:12},smallButton:{paddingVertical:8,paddingHorizontal:12,marginTop:0},
  goldText:{color:GOLD,fontSize:12,fontWeight:"800"},medalRow:{flexDirection:"row",flexWrap:"wrap",gap:9,marginTop:10},medal:{flexGrow:1,minWidth:"28%",backgroundColor:PANEL,borderRadius:14,padding:12,alignItems:"center"},medalText:{fontSize:10,color:"#D6D9DF",marginTop:5,fontWeight:"700"},tiny:{fontSize:10,color:"#77808C",lineHeight:15,marginTop:8},
  postHead:{flexDirection:"row",alignItems:"center",gap:10},avatar:{width:38,height:38,borderRadius:19,backgroundColor:"#2A2A22",alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#68552A"},avatarText:{color:GOLD,fontWeight:"900",fontSize:16},
  postName:{color:"#F4F5F6",fontSize:13,fontWeight:"800"},tag:{color:GOLD,fontSize:10,backgroundColor:"#2B261A",paddingHorizontal:9,paddingVertical:5,borderRadius:8},postCaption:{color:"#D2D7DE",fontSize:13,marginTop:14},postMetric:{fontSize:16,fontWeight:"900",color:GOLD,marginTop:9},actionRow:{flexDirection:"row",gap:20,borderTopWidth:1,borderTopColor:"#252B34",marginTop:12,paddingTop:10},actionText:{color:"#D7DCE3",fontSize:12,fontWeight:"700"},
  progressTrack:{height:6,backgroundColor:"#29303A",borderRadius:4,marginTop:12,overflow:"hidden"},progressFill:{height:6,backgroundColor:GOLD,borderRadius:4},cardTitle:{fontSize:14,color:"#F1F3F5",fontWeight:"800"},bodyText:{fontSize:12,color:"#C9CED6",lineHeight:18,marginTop:8},
  pillWrap:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:12},pill:{borderWidth:1,borderColor:"#333B46",borderRadius:30,paddingHorizontal:12,paddingVertical:9},pillActive:{backgroundColor:GOLD,borderColor:GOLD},pillText:{fontSize:11,color:"#D9DEE5",fontWeight:"700"},
  map:{height:240,borderRadius:16,marginTop:12},row:{flexDirection:"row",alignItems:"center",gap:10},rowBetween:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},rank:{fontSize:17,color:GOLD,fontWeight:"900",width:22},input:{backgroundColor:"#0B0E12",borderWidth:1,borderColor:"#303743",borderRadius:10,padding:12,color:"#F2F4F6",marginTop:8,marginBottom:10,fontSize:13},label:{fontSize:11,color:MUTED,fontWeight:"700",marginTop:8},
  settingRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#272E38"},nav:{flexDirection:"row",justifyContent:"space-around",backgroundColor:"#101318",borderTopWidth:1,borderTopColor:"#242B34",paddingTop:8,paddingBottom:Platform.OS==="ios"?6:10},navItem:{alignItems:"center",minWidth:54},navIcon:{fontSize:20,color:"#818A96"},navText:{fontSize:9,color:"#818A96",marginTop:3,fontWeight:"700"}
});
