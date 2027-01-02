// All that the studio says, in English and Swedish. English is what the code and the page say. The browser chooses
// the language, and a choice in the menu comes first. Names of saved models are in site/swedish.js.
// A test checks that nothing that the page or the code says is missing here.
const table = text => new Map(text.trim().split('\n').map(line => line.split(' = ')))

/** English = Swedish. {0} and {1} stand for what is filled in. */
export const phrases = table(`
Sounds and voices = Ljud och röster
Sounds = Ljud
Could not prepare sound. = Det gick inte att skapa ljudet.
Preparing sound… = Skapar ljud…
Seed = Frö
Sound effect = Ljudeffekt
Sound effects = Ljudeffekter
Voices = Röster
Find a voice or line… = Sök efter röst eller replik…
Find a voice or line = Sök efter röst eller replik
Voice = Röst
Swedish line = Svensk replik
Playback = Uppspelning
Reset = Återställ
Age, mood, dialect and words are part of the recording. Play again to hear your changes. = Ålder, känsloläge, dialekt och ord hör till inspelningen. Spela igen för att höra dina ändringar.
Download WAV = Hämta WAV
Recipe JSON = Recept i JSON
Pitch (semitones) = Tonhöjd (halvtoner)
Speaker size = Talarens storlek
Pace = Tempo
Warmth = Värme
Strength = Styrka
Room = Rum
Could not play or save the recording. Try again. = Det gick inte att spela eller spara inspelningen. Försök igen.
Preparing WAV… = Skapar WAV…
No voice or line found. = Ingen röst eller replik hittades.
Light, lilting woman = Ljus, melodisk kvinnoröst
Bright, welcoming woman = Klar, välkomnande kvinnoröst
Clear, lively woman = Tydlig, livlig kvinnoröst
Soft-spoken woman = Mjuk, lågmäld kvinnoröst
Upbeat, resonant man = Glad, klangfull mansröst
Warm, unhurried man = Varm, lugn mansröst
Man with a measured greeting = Mansröst med en lugn hälsning
Brisk, conversational man = Pigg, vardaglig mansröst
Quiet, low-pitched man = Lågmäld, mörk mansröst
Courteous Swedish host = Artig svensk värd
What’s new = Nyheter
Realism Foundry 3D · Asset Library & Studio = Realism Foundry 3D · Modellbibliotek och studio
Menu = Meny
What is new = Nyheter
Local build = Lokal version
Resources = Länkar
Agent guide ↗ = Guide för agenter ↗
Language = Språk
Catalog and licenses = Katalog och licenser
MIT license = MIT-licens
JSON catalog = Katalog i JSON
Three.js license = Licens för Three.js
Interactive 3D preview = Modellen i 3D
Loading 3D model… = Hämtar modellen…
Drag or use arrow keys to rotate. To pan, hold Space while dragging or pressing an arrow key, or slide two fingers. Scroll or pinch to zoom. = Dra eller använd piltangenterna för att vrida. Håll ned blanksteg och dra, eller dra med två fingrar, för att flytta. Rulla eller nyp för att zooma.
Library = Bibliotek
What changed in this model = Vad som har ändrats i modellen
Changed by you = Ändrad av dig
Undo all = Ångra allt
View = Vy
Put the model and the view back = Ställ tillbaka modellen och vyn
Reset view = Återställ vyn
Whole screen = Hela skärmen
More = Mer
See the face up close = Se ansiktet på nära håll
Face = Ansikte
Copy link = Kopiera länk
Link copied = Länken är kopierad
Help = Hjälp
Show or hide the settings = Visa eller dölj inställningarna
Settings beside the model = Inställningar bredvid modellen
How to move the model = Så flyttar du modellen
Close help = Stäng hjälpen
Turn = Vrid
Drag, or = Dra, eller
Drag with one finger = Dra med ett finger
Move = Flytta
Space = Blanksteg
and drag, or = och dra, eller
Drag with two fingers = Dra med två fingrar
Zoom = Zooma
Scroll = Rulla
Pinch = Nyp
Open = Öppna
Click or drag what opens or moves = Klicka på eller dra i det som går att öppna eller röra
Tap or drag what opens or moves = Tryck på eller dra i det som går att öppna eller röra
Pose = Pose
Drag hands, feet or head = Dra i händer, fötter eller huvud
Play a movement once, then drag hands, feet or head = Spela en rörelse en gång och dra sedan i händer, fötter eller huvud
Choose Face, then drag the chin, the brows, the eyes or a corner of the mouth = Välj Ansikte och dra sedan i hakan, ögonbrynen, ögonen eller en mungipa
Movements = Rörelser
Movement = Rörelse
Play = Spela
Play again = Spela igen
Stop = Stoppa
Stop and go back to the first pose = Stoppa och gå tillbaka till första posen
Parts that move = Delar som rör sig
Customize = Anpassa
Models and settings = Modeller och inställningar
Model library = Modellbibliotek
Search 3D models, materials… = Sök modeller, material…
Search models = Sök modeller
Clear search = Rensa sökningen
Categories = Kategorier
Filter = Filter
Active filters = Valda filter
Close filters = Stäng filter
Layout view = Visningssätt
Card grid = Kort
Grid view = Visa som kort
Compact list = Lista
List view = Visa som lista
Sort by = Sortera efter
New first = Nya först
Animated = Kan röra sig
Recent changes = Senaste ändringar
New and old = Nya och gamla
New or changed = Nya eller ändrade
New = Ny
Additions = Tillägg
Changed = Ändrad
Done = Klar
Library pages = Sidor i biblioteket
Previous = Föregående
Next = Nästa
Model customizer = Anpassa modellen
Variants = Varianter
Settings = Inställningar
Find a setting… = Hitta en inställning…
Find a setting = Hitta en inställning
Groups of settings = Grupper av inställningar
New random skin = Ny slumpad hud
Skin from photos… = Hud från foton…
Remove photo skin = Ta bort hud från foton
Sharing is unavailable for photo skins. Choose Remove photo skin to share the other settings. = En modell med hud från foton går inte att dela. Välj Ta bort hud från foton för att dela de andra inställningarna.
Export = Export
Segments by distance = Segment efter avstånd
Distance = Avstånd
Suggested = Förslag
Recipe for agents = Recept för agenter
Copy JSON = Kopiera JSON
Download GLB = Ladda ned GLB
Copy this link = Kopiera länken
Automatic copying is unavailable. Select and copy the address below. = Det gick inte att kopiera automatiskt. Markera och kopiera adressen nedan.
Model link = Länk till modellen
Close = Stäng
Show older = Visa äldre
Skin from photos = Hud från foton
Use a sharp front photo in even light and only with permission. Photos stay on this device. Side photos are optional. = Använd ett skarpt foto framifrån i jämnt ljus, och bara med tillåtelse. Fotona stannar på den här enheten. Foton från sidan är frivilliga.
Front = Framifrån
Their left side = Vänster sida
Their right side = Höger sida
Drop a photo here or choose one = Släpp ett foto här eller välj ett
Photo landmarks = Punkter i fotot
Move a point = Flytta en punkt
Undo point = Ångra punkten
Cancel = Avbryt
Make skin = Gör huden
Reduced motion turns lights off = Ljusen är släckta eftersom du har valt mindre rörelse
v{0}. Show what changed in {1} = v{0}. Visa vad som har ändrats i {1}
Second hand = Sekundvisare
Relative = Relativ
Custom = Egen
Shirt, Top and Pattern choose the colour and cut of the whole dress. = Skjortans färg, snitt och mönster gäller hela klänningen.
Fitted briefs stay on. Muscle shapes the exposed thighs and calves. = Kalsongerna sitter kvar. Muskler formar låren och vaderna.
With no shirt, Figure shows a sports bra below {0}% and a bare chest from {0}%. = Utan skjorta visar Figur en sport-bh under {0} % och bar överkropp från {0} %.
Off = Av
Undo {0} = Ångra {0}
Skin made from photos. It is in the GLB you download, not in the recipe. = Huden är gjord från foton. Den följer med i den GLB du laddar ned men inte i receptet.
Export failed. Try another recipe. = Exporten misslyckades. Prova andra inställningar.
Copied = Kopierat
Select the JSON above to copy = Markera texten ovan för att kopiera
All = Alla
All categories, leave {0} = Alla kategorier, lämna {0}
Nothing has {0}. Showing {1} without. = Inget har {0}. Visar {1} utan.
No models match here. = Inga modeller passar här.
No models match. Try another word. = Inga modeller passar. Prova ett annat ord.
No models match {0}. Try another word. = Inga modeller passar {0}. Prova ett annat ord.
Show {0} in all categories = Visa {0} i alla kategorier
Show {0} without filters = Visa {0} utan filter
{0} models = {0} modeller
{0} of {1} models = {0} av {1} modeller
Remove {0} = Ta bort {0}
Clear = Rensa
Could not load {0}. Check your connection and try again. = Det gick inte att hämta {0}. Kontrollera anslutningen och försök igen.
The link is incomplete, invalid or from an unsupported version. = Länken är ofullständig, felaktig eller från en version som inte stöds.
The model could not be loaded. Check your connection and try again. = Det gick inte att hämta modellen. Kontrollera anslutningen och försök igen.
What happened in the last {0} releases = Vad som har hänt i de senaste {0} utgåvorna
This is a local build without release history. = Det här är en lokal version utan historik.
Name = Namn
Best match = Bäst träff
Material = Material
New options: {0} = Nya inställningar: {0}
New choices for {0}: {1} = Nya val för {0}: {1}
Version {0}. The version is the release that last changed the model. = Version {0}. Versionen är den utgåva som senast ändrade modellen.
Shared code = Delad kod
Version {0}. Each release, newest first. = Version {0}. Alla utgåvor, den nyaste först.
Release notes ↗ = Om utgåvan ↗
A new version of the studio = Ny version av studion
New version. {0} = Ny version. {0}
Updating soon. Move the mouse or press a key to wait. = Uppdaterar snart. Rör musen eller tryck för att vänta.
Updating the studio… = Uppdaterar studion…
The studio is updated = Studion är uppdaterad
Could not update. Try again later. = Kunde inte uppdatera. Försök igen senare.
Now = Nu
Later = Senare
The skin from your photos does not come along. = Huden från dina foton följer inte med.
The download stops if you update now. = Nedladdningen avbryts om du uppdaterar nu.
Kitchen = Kök
Bar = Bar
Exterior = Utomhus
Interior = Inomhus
Characters = Figurer
Coffee equipment = Kaffeutrustning
Tableware = Porslin
Drinks & glasses = Drycker och glas
Snacks = Snacks
Bar tools = Barverktyg
Equipment = Utrustning
Waterfront = Vattnet
Garden = Trädgård
Vehicles = Fordon
Furniture = Möbler
Plants = Växter
Decor & lighting = Dekoration och belysning
Toys = Leksaker
Materials = Material
Panelling & ceilings = Paneler och tak
People = Människor
Animals = Djur
Water & washing = Vatten och tvätt
Weather & outdoors = Väder och uteliv
Machines & electricity = Maskiner och el
{0} more. = {0} till.
{0}% {1} = {0} % {1}
Only in code shared with other models: = Bara i kod som delas med andra modeller:
Mark {0} on the left of the photo. = Markera {0} till vänster i fotot.
Mark {0} on the right of the photo. = Markera {0} till höger i fotot.
Mark {0}. = Markera {0}.
the pupil of their right eye = pupillen i personens högra öga
the pupil of their left eye = pupillen i personens vänstra öga
the tip of the nose = nästippen
the right corner of their mouth = personens högra mungipa
the left corner of their mouth = personens vänstra mungipa
the lowest point of the chin = hakans lägsta punkt
where the ear meets the cheek = där örat möter kinden
Start with their right eye, on the left of the photo. Use an unmirrored photo. = Börja med personens högra öga, till vänster i fotot. Använd ett foto som inte är spegelvänt.
Use a photo with the nose facing left. = Använd ett foto där näsan pekar åt vänster.
Use a photo with the nose facing right. = Använd ett foto där näsan pekar åt höger.
Undo correction = Ångra rättelsen
Flip photo = Spegelvänd fotot
Swap both pairs = Byt plats på båda paren
Swap pupils = Byt plats på pupillerna
Swap mouth corners = Byt plats på mungiporna
Move a point… = Flytta en punkt…
Drag a highlighted mark or choose a point below. = Dra i en gul punkt eller välj en punkt nedan.
Check the correction, then choose Make skin. = Kontrollera rättelsen och välj sedan Gör huden.
Drag a point to adjust it. Add a side or make the skin. = Dra i en punkt för att justera den. Lägg till en sida eller gör huden.
Move {0}. Tap its new position or use the arrow keys. = Flytta {0}. Tryck på den nya platsen eller använd piltangenterna.
This file cannot be read as a photo. = Filen går inte att läsa som ett foto.
Making the skin… = Gör huden…
{0} of {1} = {0} av {1}
less than 0.1 m = mindre än 0,1 m
{0} sets the smoothness instead. It is now {1} ({2}). = {0} avgör i stället hur jämn den blir. Nu är den {1} ({2}).
This model has no adjustable segments. = Modellen har inga segment att ställa in.
Its recipe sets the detail itself. = Receptet bestämmer detaljnivån själv.
Its widest round part is {0} across with {1} sides, which looks round from {2} away. = Den bredaste runda delen är {0} bred och har {1} sidor. Den ser rund ut från {2}.
Now {0} segments. = Nu {0} segment.
The widest round part is {0} across with {1} sides, which looks round from {2} away. = Den bredaste runda delen är {0} bred och har {1} sidor. Den ser rund ut från {2}.
It has no full circle, so its width of {0} is used, which looks round from {1} away. = Den har ingen hel cirkel, så bredden {0} används. Den ser rund ut från {1}.
{0}, now {1}, also changes the shape. = {0}, nu {1}, ändrar också formen.
This is an estimate for a smooth outline only. The flat sides may miss the true curve by {0} of a pixel. A larger model or a nearer camera needs more. So does a narrower field of view ({1}° here) or a taller viewport ({2} pixels here). This recipe takes {3} to {4}. Nothing changes until you choose Use. = Det här är en uppskattning som bara gäller en jämn kontur. De plana sidorna får avvika {0} pixel från den riktiga kurvan. En större modell eller en närmare kamera behöver fler. Det gör också en smalare bildvinkel ({1}° här) eller en högre bild ({2} pixlar här). Receptet tar {3} till {4}. Inget ändras förrän du väljer Använd.
Now {0} = Nu {0}
This view, {0} = Den här vyn, {0}
minimum = minst
maximum = högst
Enough = Räcker
Too few = För få
In use = Används
Use|button = Använd
{0}: {1} segments = {0}: {1} segment
Drag to turn · Drag hands, feet or head = Dra för att vrida · Dra i händer, fötter eller huvud
Drag to turn · Tap or drag what opens or moves = Dra för att vrida · Tryck på eller dra i det som går att öppna eller röra
Drag to turn · Click or drag what opens or moves = Dra för att vrida · Klicka på eller dra i det som går att öppna eller röra
Drag to turn · Two fingers to move · Pinch to zoom = Dra för att vrida · Två fingrar flyttar · Nyp zoomar
Drag to turn · Space + drag to move · Scroll to zoom = Dra för att vrida · Blanksteg + dra flyttar · Rulla zoomar
{0}|does not fit = Det går inte ihop: {0}
Custom colour for {0} = Egen färg för {0}
Filter, {0} active = Filter, {0} valda
{0} or {1} = {0} eller {1}
Could not load model = Det gick inte att hämta modellen
Retry = Försök igen
Preview unavailable = Det går inte att visa modellen
Check your connection and WebGL, or = Kontrollera anslutningen och WebGL, eller
download models from GitHub = ladda ned modeller från GitHub
Reload preview = Ladda om
Cannot open this model = Det går inte att öppna modellen
Return to the model library = Till modellbiblioteket
Category = Kategori
Brass = Mässing
Steel = Stål
Walnut = Valnöt
Glass = Glas
Ceramic = Keramik
Coffee = Kaffe
Beer = Öl
Cocktails = Cocktails
Oktoberfest = Oktoberfest
Christmas = Jul
New Year = Nyår
Midsummer = Midsommar
Crayfish party = Kräftskiva
Seating = Att sitta på
Lighting = Belysning
Storage = Förvaring
Flooring = Golv
Material|tags = Material
Theme|tags = Tema
Season|tags = Högtid
Use|tags = Användning
Look|group = Utseende
Size|group = Storlek
Time|group = Tid
Export|group = Export
Use|group = Användning
Pose|group = Pose
Body|group = Kropp
Face|group = Ansikte
Hair|group = Hår
Clothes|group = Kläder
Shoes|group = Skor
Accessories|group = Accessoarer
GLB clip = Rörelse i filen
Model clip = Modellens rörelse
Library action = Rörelse från Foundry
Studio demo = Visning i studion
Hands · 10× = Visare · 10×
Hands · 600× = Visare · 600×
Lift shaker cap = Lyft shakerns lock
Shaker cap = Shakerns lock
Lift cap = Lyft kapsylen
Cap = Kapsyl
Pull tab = Dra i fliken
Tab = Flik
Foil and cork = Folie och kork
Lift stopper = Lyft proppen
Stopper = Propp
Lift dasher = Lyft droppinsatsen
Dasher = Droppinsats
Raise wings = Lyft vingarna
Wings = Vingar
Turn screw = Vrid skruven
Turn the screw = Vrid skruven
Drive screw and raise wings = Skruva ned och lyft vingarna
Screw and wings = Skruv och vingar
driven in = nedskruvad
on = på
off = av
up = uppe
down = nere
raised = höjda
lowered = sänkta
level = rakt
closed = stängd
open = öppen
straight = rakt
turned = vridet
folded = uppfällt
made = bäddat
unmade = obäddat
pulled = dragen
in = inne
out = ute
locked = låst
as set = som vald
stopped = stoppad
playing = spelar
forward = framme
back = bakåt
none = inget
wide = brett
relaxed = avslappnade
puckered = plutande
to their right = åt personens höger
to their left = åt personens vänster
ahead = rakt fram
Open door = Öppna dörren
Door = Dörr
Light on and off = Tänd och släck
Light = Ljus
Turn the spots = Vrid spotlightsen
Spot = Spotlight
Tap levers = Tapparnas spakar
Lever = Spak
Pour espresso · left group = Brygg espresso · vänster
Pour espresso · right group = Brygg espresso · höger
Steam = Ånga
Paddles = Bryggspakar
Paddle = Bryggspak
Steam wands = Ångrör
Steam wand = Ångrör
Portafilters = Portafilter
Portafilter = Portafilter
Pressure gauge = Tryckmätare
Swell and passage = Dyning och färd
Open doors = Öppna dörrarna
Left door = Vänster dörr
Right door = Höger dörr
Left doors = Vänster dörrar
Right doors = Höger dörrar
Drawers = Lådor
Drawer = Låda
Ride = Kör
Kickstand = Stöd
Handlebar = Styre
Turn the pedals = Vrid pedalerna
Service hatch = Servicelucka
Open flap and door = Öppna klaff och dörr
Flap = Klaff
Make / unmake bed = Bädda och bädda upp
Duvet = Täcke
Twinkle = Blinka
Light fade = Tona ljuset
Candle flicker = Fladdrande ljus
Shimmer = Skimmer
Fireworks = Fyrverkeri
Record and arm = Skiva och arm
Record = Skiva
Wind crank = Veva
Wind the crank = Veva
Swivel horn = Vrid tratten
Horn = Tratt
Press button = Tryck på knappen
Ring the bell = Ring på klockan
Draught · 3× = Vinddrag · 3×
Graze and grow back = Beta, och växa upp igen
Mow and grow back = Klipp, och växa upp igen
Walk across = Gå över
New snow = Nysnö
Thaw = Tö
The grass rises again = Gräset reser sig igen
Pull the trigger = Tryck av
Trigger = Avtryckare
Prime = Ladda
Slide = Mantel
Turn the drum = Vrid trumman
Drum = Trumma
Drop the clip = Släpp magasinet
Clip = Magasin
Blade on and off = Tänd och släck klingan
Blade = Klinga
Raise the handle = Lyft handtaget
Handle = Handtag
Fold strut = Fäll stödet
Strut = Stöd
Swing on hook = Gunga på kroken
Push the board = Knuffa till tavlan
Open umbrella = Öppna paraplyet
Umbrella = Paraply
Look around = Se sig om
Nod = Nicka
Turn round = Vänd sig om
Headwind = Motvind
Expressions = Ansiktsuttryck
Move the eyes = Rör ögonen
Idle = Stå stilla
Walk = Gå
Run = Springa
Sit = Sätta sig
Mouth = Mun
Smile = Leende
Lips = Läppar
Brows = Ögonbryn
Eyelids = Ögonlock
Eyes = Blick
Blink = Blinka
Wag tail = Vifta på svansen
Breathe = Andas
Walk in place = Gå på stället
Open eyes = Öppna ögonen
Swim = Simma
Dabble = Leta mat vid ytan
Upend = Dyka med stjärten upp
Eat = Äta
Preen = Putsa sig
Roost = Vila
Quack = Kvacka
Flap the wings = Flaxa
Take off = Lyfta
Fly = Flyga
Glide = Glidflyga
Land = Landa
Bite = Bita
Wriggle = Slingra sig
Crawl = Krypa
Burrow = Gräva ned sig
Stalk = Smyga
Trot = Trava
Turn = Svänga
Climb = Klättra
Tail up = Svansen i vädret
Stretch = Sträcka på sig
Groom = Tvätta sig
Swat = Slå med tassen
Pounce = Kasta sig fram
Curl up = Rulla ihop sig
Sleep = Sova
Carried = Bäras
look = titta
walk = gå
run = springa
sniff = nosa
listen = lyssna
eat = äta
freeze = stelna till
curl = rulla ihop sig
ball = ligga hoprullad
uncurl = rulla ut sig
rest = vila
squirm = vrida sig
`)

/** Kinds of model and, in the same way, names of settings and choices. kind.key and key.choice come before the key and the choice. */
const keyed = text => new Map(text.trim().split('\n').flatMap(line => line.split(' | ')).map(pair => { const at = pair.indexOf(': '); return [pair.slice(0, at), pair.slice(at + 2)] }))
export const kindWords = keyed(`
espresso: Espressomaskin | grinder: Kaffekvarn | jug: Mjölkkanna | bean: Kaffeböna | mug: Kaffemugg | saucer: Fat | spoon: Sked | glass: Dricksglas
drink: Dryck i glas eller kopp | bottle: Flaskor och burkar | snacks: Snacks | shaker: Cocktailshaker | jigger: Dubbelt spritmått | strainer: Cocktailsil
scoop: Isskopa | corkscrew: Korkskruv | coaster: Underlägg | toolMat: Barmatta | fridge: Dryckeskyl | glassShelf: Glashylla | taps: Öltorn | bell: Receptionsklocka
chalkboard: Griffeltavla | clock: Väggklocka | lampshade: Lampskärm | spotlights: Spotlights | lamp: Lampa | gramophone: Grammofon | stool: Barstol
banquette: Häftad väggsoffa | loungeTable: Loungebord | sofa: Soffa eller fåtölj | desk: Skrivbord | deskChair: Skrivbordsstol | bookcase: Bokhylla | cabinet: Skåp
wardrobe: Garderob | chest: Byrå | curtain: Gardin | secretary: Sekretär | loftBed: Loftsäng | bicycle: Cykel | escooter: Elsparkcykel | belongings: Tillhörigheter
palm: Krukpalm | houseplant: Krukväxt | winter: Vinterpynt | summer: Vår- och sommarpynt | oktoberfest: Oktoberfest | newYear: Nyårspynt | board: Bräda | slab: Golv eller skiva
counterFront: Barfront | cofferedCeiling: Kassettak | blaster: Skumpilsvapen | blasterGear: Pil, bandolär och glasögon | lightSabre: Ljussabel | sandToys: Sandleksaker
waterfront: Vid vattnet | tree: Lövträd | shrub: Buske | hedge: Häck | climber: Klätterväxt | weeds: Ogräs | fallenLeaves: Höstlöv | grass: Gräs och äng | waterPlants: Växter i och längs ån | tracks: Spår i snö och gräs | dugTurf: Uppgrävd gräsmatta | human: Människa | child: Barn | fish: Fisk | shark: Haj | pony: Ponny | mussel: Mussla | butterfly: Fjäril
hedgehog: Igelkott | earthworm: Daggmask | bird: Fågel | squirrel: Ekorre | dog: Hund | cat: Katt | duck: And
`)

export const settingWords = keyed(`
diameter: Diameter | depth: Djup | rim: Ram | face: Urtavla | hands: Visare | accent: Detaljfärg | glass: Glas | numbers: Siffror | ticks: Minutstreck | hour: Timme | minute: Minut | second: Sekund
length: Längd | width: Bredd | thickness: Tjocklek | grain: Ådring | fade: Blekning | wearWidth: Slitagets bredd | wear: Slitage | roughness: Strävhet | seed: Variation | height: Höjd | segments: Segment
finish: Yta | shape: Form | radius: Radie | optics: Ljusbrytning | liquid: Vätska | level: Nivå | closure: Förslutning | detail: Detaljnivå | sides: Sidor runtom | taper: Avsmalning | bowl: Skål | wall: Vägg
floor: Botten | handle: Handtag | tube: Rör | attachment: Fäste | glaze: Glasyr | interior: Insida | well: Fördjupning | style: Stil | shaft: I sitt ställ | drive: Inskruvad | print: Tryck | wet: Vått
layout: Uppställning | shelves: Hyllor | open: Öppen | size: Storlek | drop: Häng | glow: Sken | colour: Färg | lining: Foder | cord: Sladd | spots: Antal spotlights | metal: Metall | pose: Pose
count: Antal | lever: Spak | tags: Märken | groups: Grupper | body: Kropp | panel: Panel | trim: Lister | grip: Grepp | hopper: Behållare | roast: Rostning | upholstery: Klädsel | bays: Fack
compression: Hoptryckt | item: Sak | motion: Rörelse | light: Ljus | material: Material | hanging: Upphängd | fit: Passning | backThickness: Ryggens tjocklek | backLean: Ryggens lutning
behind: Djup bakom | text: Text | lit: Tänd | lenses: Linser | seats: Platser | chaise: Schäslong | chaiseWidth: Schäslongens bredd | chaiseDepth: Schäslongens djup | fabric: Tyg | legs: Ben | seam: Söm
board: Skiva | left: Vänster | right: Höger | contents: Innehåll | backs: Ryggar | doors: Dörrar | plinth: Sockel | opening: Öppning | base: Underrede | look: Utseende | hinges: Gångjärn
shares: Lådornas höjd | bare: Öppna fack | seatHeight: Sitthöjd | cushion: Dyna | drawers: Lådor | step: Trappsteg | rows: Rader | heights: Radernas höjd | front: Front | cloth: Tyghöjd | panels: Våder
drawn: Fördragen | sweep: Undansvept | rod: Stång | frame: Ram | post: Stolpe | bars: Styre | fittings: Beslag | leather: Läder | mudguards: Stänkskärmar | rack: Pakethållare | basket: Korg
chainguard: Kedjeskydd | lights: Lampor | stand: Stöd | steer: Styrutslag | crank: Vev | grips: Handtag | stem: Stam | display: Skärm | hatch: Lucka | flap: Klaff | door: Dörr | computer: Dator
power: Påslagen | mattress: Madrass | bedding: Sängkläder | duvetCover: Påslakan | pillowcase: Örngott | lamp: Lampa | books: Böcker | headphones: Hörlurar | piece: Del | ribbon: Band | sag: Häng
scatter: Spridning | bell: Klocka | flutes: Räfflor | turn: Vridning | track: Spår | lift: Lyft | wood: Trä | horn: Tratt | label: Etikett | travel: Knappens väg | press: Intryckt | foot: Fot
tracks.surface: Mark | by: Spår av | passes: Antal gånger | bend: Sväng | snow: Snödjup | fallen: Nysnö efteråt | melted: Smält efteråt | tracks.wet: Blöt mark | hours: Timmar sedan dess | tracks.size: Bitens storlek
type: Sort | grass.flowers: Blommor | bloom: Blommor per m² | month: Månad | tufts: Tuvor | growth: Växtkraft | grass.dry: Torra strån | density: Täthet | grass.width: Stråens bredd | grass.lean: Lutning | bitten: Betat | grass.size: Bitens storlek | waterPlants.size: Sträckans längd | flow: Ström
slate: Skiffer | border: Kant | dust: Kritdamm | chalk: Krita | food: Mat | serving: Servering | fill: Fyllning | word: Ord | fronds: Blad | girth: Stammens tjocklek | pruned: Uppstammat | tree.spread: Kronans bredd | shrub.spread: Bredd | climber.spread: Bladens utbredning | climber.growth: Hur långt den vuxit | climber.support: Växer på | shrub.girth: Stammarnas tjocklek | spread: Spridning | pot: Kruka | tone: Ton | gloss: Glans
coffer: Kassett | paint: Målning | tip: Spets | foam: Skum | trigger: Avtryckare | slide: Mantel | meshes: Separata delar | darts: Pilar | strap: Rem | lens: Lins | button: Knapp | blade: Klinga
reach: Räckvidd | species: Art | plumage: Dräkt | colours: Färgerna sparas | sex: Kön | form: Form | jaw: Käke | dorsal: Ryggfena | build: Kroppsbyggnad | season: Årstid | coat: Päls | blanket: Täcke | soil: Jord | grass: Gräs | beside: Bredvid | age: Ålder
condition: Skick | breed: Ras | collar: Halsband | mouth: Mun | bird: Fågel | eyes: Ögonfärg | pupils: Pupiller | motions: Alla rörelser i filen | haze: Dis | fizz: Bubblor | bead: Kulor | top: Topp
foamColour: Skummets färg | coarse: Grovt skum | ice: Is | iceSize: Isens storlek | garnish: Garnering | frost: Imma
bottle.glass: Glas | drink.glass: Glas | lamp.stand: Fot | chalkboard.stand: Stöd | blaster.stand: Ställ | bicycle.frame: Ram | bicycle.rack: Pakethållare | desk.top: Skiva | loungeTable.top: Skiva
drink.top: Överst | drink.foam: Skum | gramophone.crank: Vev | bicycle.crank: Pedalernas läge | wardrobe.lit: Tänd | corkscrew.lever: Spak | clock.depth: Djup | palm.stem: Stam | flower: Blommor | ledge: Till hyllans kant | houseplant.base: Fat under | houseplant.wall: Till väggen | houseplant.drop: Hänger ned | glass.stem: Ben | mug.wall: Vägg
fridge.lit: Belyst | bell.foot: Fot | curtain.foot: Golvkontakt | waterfront.light: Ljus | winter.light: Ljus | loftBed.stand: Stativ | dog.coat: Päls | cat.coat: Päls | stool.seat: Sits | taps.drop: Dropplåt
figure: Figur | weight: Vikt | muscle: Muskler | waist: Midja | skin: Hud | complexion: Hudens skick | pores: Porer | freckles: Fräknar | moles: Födelsemärken | blotches: Rodnad | hair: Frisyr | hairDetail: Hårets detaljnivå
beard: Skägg | hairColour: Hårfärg | eyebrowColour: Ögonbrynens färg | beardColour: Skäggets färg | moustacheColour: Mustaschens färg | grey: Grått hår | eyeDetail: Ögonens detaljnivå | hat: Hatt | hatColour: Hattens färg
hatPattern: Hattens mönster | hatAccent: Hattens andra färg | hatSize: Hattens storlek | partyPattern: Partyhattens mönster | hatDetail: Hattens detaljnivå | glasses: Glasögon | glassesColour: Glasögonens färg
headphonesColour: Hörlurarnas färg | earrings: Örhängen | necklace: Halsband | ring: Ring | bracelet: Armband | watch: Klocka | watchStrap: Klockans armband | watchDial: Klockans urtavla | pattern: Skjortans mönster
shirtAccent: Skjortans andra färg | shirt: Skjortans färg | sleeves: Ärmar | tucked: Instoppad | braces: Hängslen | bracesColour: Hängslenas färg | jacket: Jacka | jacketColour: Jackans färg | lapelColour: Slagens färg
waistcoat: Väst | waistcoatPattern: Västens mönster | waistcoatAccent: Västens andra färg | waistcoatBack: Västens rygg | waistcoatLapels: Västens slag | jacketPattern: Jackans mönster | jacketAccent: Jackans andra färg
pocketSquare: Näsduk i fickan | pocketSquareColour: Näsdukens färg | lapelFlower: Blomma på slaget | tie: Slips | shirtButtons: Skjortans knappar | tieColour: Slipsens färg | tiePattern: Slipsens mönster
tieAccent: Slipsens andra färg | tieKnot: Slipsens knut | scarf: Halsduk | scarfColour: Halsdukens färg | scarfPattern: Halsdukens mönster | scarfAccent: Halsdukens andra färg | bottom: Nedre plagg | trousers: Byxornas färg
trouserPattern: Byxornas mönster | trouserAccent: Byxornas andra färg | trouserDetail: Byxornas detaljnivå | skirt: Kjolens färg | apron: Förkläde | apronPattern: Förklädets mönster | apronAccent: Förklädets andra färg
apronLength: Förklädets längd | apronStraps: Förklädets band | apronBack: Förklädets rygg | skirtPattern: Kjolens mönster | skirtAccent: Kjolens andra färg | socks: Strumpor | sockPattern: Strumpornas mönster
sockAccent: Strumpornas andra färg | tights: Strumpbyxor | tightsPattern: Strumpbyxornas mönster | tightsAccent: Strumpbyxornas andra färg | tightsSheerness: Strumpbyxornas genomskinlighet | nails: Naglar
nailLength: Naglarnas längd | lipstick: Läppstift | eyeMakeup: Ögonsmink | blush: Rouge | shoes: Skornas färg | shoeStyle: Skor | shoePattern: Skornas mönster | shoeAccent: Skornas andra färg | shoeEU: Skostorlek (EU)
shoeSize: Relativ skostorlek | heelRise: Klackhöjd | shoeDetail: Skornas detaljnivå | seat: Sitthöjd | feet: Fötter | ringHeight: Fotringens höjd | ringRadius: Fotringens radie | rest: Arm på en yta | surface: Ytans höjd
surfaceEdge: Ytans kant | surfaceTurn: Ytans vinkel | hold: Håller | skeleton: Skelett för rörelse | animation: Gång i filen | expressions: Levande ansikte | smile: Leende | speech: Tal | blink: Blundar | pucker: Plutar
browLift: Höjda ögonbryn | headWidth: Huvudets bredd | headLength: Huvudets längd | neck: Halsens bredd | hairLength: Hårets längd | eyeSize: Ögonens storlek | eyeOpening: Ögonens öppning | noseSize: Näsans storlek
noseWidth: Näsans bredd | noseBridge: Näsrygg | noseTip: Nästipp | ears: Öron | brows: Ögonbryn | browHeight: Ögonbrynens höjd
human.detail: Hela figurens detaljnivå | human.top: Överdel | human.legs: Benen när man sitter | human.grip: Greppets bredd | human.metal: Smyckenas metall | human.stand: Står på | human.lenses: Glasens ton | human.jaw: Käke
human.headphones: Hörlurar | human.collar: Krage
`)

export const choiceWords = keyed(`
species.box: Buxbom | privet: Liguster | beech: Bok | layout.corner: Hörn | patio: Uteplats | near: Nära
none: Ingen | off: Av | on: På | no: Nej | yes: Ja | auto: Automatisk | style: Som stilen | match: Likadan | original: Ursprunglig | usual: Vanlig | mixed: Blandat | normal: Normal | default: Standard | standard: Standard | classic: Klassisk | straight: Rak
numbers.none: Inga | garnish.none: Ingen | ice.none: Ingen | contents.none: Inget | hair.none: Inget | beard.none: Inget | glasses.none: Inga | hat.none: Ingen | shirt.none: Ingen | trousers.none: Inga | shoes.none: Inga | earrings.none: Inga | nails.none: Omålade
skirt.none: Ingen | bottom.none: Inget | socks.none: Inga | tights.none: Inga | drawers.none: Inga | doors.none: Inga | lights.none: Inga | legs.none: Inga | necklace.none: Inget | bracelet.none: Inget | lipstick.none: Inget | eyeMakeup.none: Inget
domed: Välvt | arabic: Arabiska | roman: Romerska | flat: Platt | beer: Öl | can: Burk | malt: Malt | triangular: Trekantig | square: Fyrkantig | pot: Låg och rund | tall: Hög | apothecary: Apoteksflaska | squat: Låg och bred | column: Kolonn | round: Rund | bell: Klockformad | slim: Smal
bordeaux: Bordeaux | burgundy: Bourgogne | flute: Flöjt | champagne: Champagne | dash: Bitterflaska | transmission: Genomlyst | alpha: Genomskinlig | screw: Skruvlock | crown: Kapsyl | stopper: Propp | cork: Kork | foil: Folie | wired: Kork med tråd
shelf: Hyllflaska | low: Låg | high: Hög | tea: Tesked | bar: Barsked | rack: I ställ | rosette: Rosett | set: Hela satsen | bare: Öppet | pendant: Pendel | sconce: Vägglampa | table: Bordslampa | votive: Värmeljus | warm: Varmvitt | walls: Mellanväggar | down: Ned | up: Upp
wine: Vin | card: Kort | star: Stjärna | clock: Klocka | barrel: Tunna | glass: Glas | deco: Art déco | plain: Enkel | light: Ljus | medium: Mellan | dark: Mörk
ferry: Skärgårdsbåt | sailboat: Segelbåt | quay: Kaj | harbour: Hamn | moored: Förtöjd | passing: Passerar | day: Dag | evening: Kväll | handbag: Handväska | umbrella: Paraply | coat: Rock | scarf: Halsduk | blazer: Kavaj | phone: Telefon | menu: Meny | napkin: Servett
bowl: Skål | natural: Obehandlad | matte: Matt | polished: Polerad | adult: Vuxen | left: Vänster | right: Höger | piped: Passpoal | stitched: Stickning | full: Full | empty: Tom | ends: I ändarna | all: Alla | slide: Skjut | hinge: Gångjärn | plinth: Sockel | legs: Ben
squareLegs: Fyrkantiga ben | flush: I liv | cover: Utanpå | shadow: Skuggfog | gap: Springa | slot: Urtag | games: Spel | throws: Plädar | both: Båda | pair: Par | diamond: Herrcykel | step-through: Lågt insteg | mixte: Mixte | swept: Bakåtböjt | painted: Målad | metal: Metall
basket: Korg | guard: Skydd | folded: Hopfällt | wheel-rack: I cykelställ | far: Långt håll | desktop: Stationär | laptop: Bärbar | made: Bäddad | unmade: Obäddad | pineCheck: Gröna rutor | indigoStripe: Indigoränder | marigold: Ringblommor | cutLeaves: Klippta blad | duskFade: Skymning
stack: Trave | stand: Ställ | tree: Gran | wreath: Krans | garland: Girland | bow: Rosett | bauble: Julkula | paperStar: Pappersstjärna | candlestick: Ljusstake | bridge: Adventsljusstake | lights: Ljusslinga | mirror: Blank | satin: Siden | glitter: Glitter | twinkle: Blinkar | steady: Lyser
stein: Ölstånka | hops: Humle | arch: Båge | bunting: Vimplar | banner: Banderoll | cluster: Klunga | bouquet: Bukett | letters: Bokstäver | streamers: Serpentiner | confetti: Konfetti | fireworks: Fyrverkeri
maypole: Midsommarstång | egg: Ägg | hangingEgg: Hängande ägg | twigs: Påskris | daffodils: Påskliljor | lantern: Lykta | moon: Måne | dill: Dill | flag: Flagga | flags: Flaggor | easel: Staffli | hook: Krok | crisps: Chips | nuts: Nötter | pretzels: Saltkringlor | heart: Hjärta | buns: Bullar
crayfish: Kräftor | dish: Fat | piece: En bit | herringbone: Fiskben | planks: Plankor | strips: Stavar | varnish: Lack | marble: Marmor | stone: Sten | hooks: Krokar | lines: Linjer | wood: Trä | pistol: Pistol | drum: Trumma | long: Lång | parts: Separata | merged: Sammanslagna
dart: Pil | bandolier: Bandolär | goggles: Glasögon | worn: Sliten | stout: Stout | lager: Lager | weizen: Veteöl | ipa: Ipa | belgian: Belgisk | sour: Sur | snifter: Kupa | taster: Provglas | irish: Irish coffee | tulip: Tulpan | beerMug: Ölsejdel | whiteWine: Vitt vin | coupe: Champagneskål
tumbler: Tumbler | highball: Highball | nosing: Provning | shot: Shot | mixing: Blandning | perch: Abborre | roach: Mört | bream: Braxen | pike: Gädda | trout: Öring | eel: Ål | swim: Simmar | hang: Hänger | flap: Sprattlar | swimmer: Simmande | fin: Bara fenan | trophy: Trofé | skeleton: Skelett
ashore: Strandad | closed: Stängd | open: Öppen | whole: Hel | cut: Avskuren | gotland: Gotlandsruss | shetland: Shetlandsponny | riding: Ridponny | foal: Föl | summer: Sommar | winter: Vinter | bay: Brun | small: Liten | large: Stor | look: Tittar upp | graze: Betar | walk: Går | trot: Travar
rest: Vilar | river: Från älven | shut: Stängd | ajar: På glänt | peacock: Påfågelöga | brimstone: Citronfjäril | tortoiseshell: Nässelfjäril | redAdmiral: Amiral | smallWhite: Rovfjäril | commonBlue: Puktörneblåvinge | male: Hane | female: Hona | spade: Spade | bucket: Hink | sieve: Sil | rake: Kratta | mould: Form | fish: Fisk | lying: Ligger | hanging: Hänger | loam: Mylla | sandy: Sandig
surface.snow: Snö | surface.long: Högt gräs | by.boots: Kängor | by.trainers: Löparskor | by.sneakers: Gymnastikskor | by.shoes: Finskor | childBoots: Barnkängor | bareFeet: Bara fötter | by.cat: Katt | by.dog: Hund | by.hedgehog: Igelkott | by.squirrel: Ekorre | by.duck: And | by.bird: Fågel | by.pony: Ponny | by.bicycle: Cykel | by.escooter: Elsparkcykel | by.car: Bil
lawn: Gräsmatta | rough: Oklippt | type.long: Högt gräs | pasture: Betesmark | meadow: Äng | season.dry: Torka | dandelion: Maskros | daisy: Tusensköna | whiteClover: Vitklöver | redClover: Rödklöver | buttercup: Smörblomma | cowParsley: Hundkäx
species.river: Allt längs ån | mussel.species.river: Flodmussla | mussel.species.blue: Blåmussla | species.edge: Strandväxter | species.water: Vattenväxter | reed: Vass | bulrush: Kaveldun | sedge: Starr | rush: Tåg | species.iris: Gul svärdslilja | loosestrife: Fackelblomster | meadowsweet: Älggräs | willowherb: Rosendunört | butterbur: Pestskråp
pelargonium: Pelargon | orchid: Orkidé | violet: Saintpaulia | cactus: Kaktus | basil: Basilika | monstera: Monstera | pothos: Gullranka | fern: Ormbunke | species.olive: Olivträd | zz: Zamiakalla | agave: Agave | species.banana: Bananplanta | yucca: Yucca | fanpalm: Solfjäderspalm | magenta: Magenta | flower.natural: Artens egen färg | flower.none: Blommar inte | terracotta: Terrakotta | saucer: Fat
yellowLily: Gul näckros | whiteLily: Vit näckros | duckweed: Andmat | ribbonweed: Bandlik nate | pondweed: Buskig nate
maple: Lönn | linden: Lind | birch: Björk | species.cherry: Körsbär | youngMaple: Ung lönn | weepingBirch: Hängbjörk | willow: Pil | hazel: Hassel | dogwood: Kornell | spirea: Spirea | barberry: Berberis | rhododendron: Rododendron | ivy: Murgröna | creeper: Vildvin | hydrangea: Klätterhortensia | wisteria: Blåregn | pergola: Pergola | support.post: Påle | support.wall: Vägg | youngBirch: Unga björkar | youngAspen: Unga aspar | sallow: Sälg | bramble: Björnbär | raspberry: Hallon | species.tall: Höga | species.low: Låga | nettle: Brännässla | thistle: Tistel | mugwort: Gråbo | dock: Skräppa | groundElder: Kirskål | plantain: Groblad | knotgrass: Trampört | annualGrass: Vitgröe | bud: Knoppar | blossom: Blommar | spring: Vår | species.oak: Ek | season.bare: Kal
lush: Frodigt | dry: Torrt | sod: Grästorva | newborn: Nyfödd | nestling: Unge i boet | juvenile: Ung | autumn: Höst | run: Springer | sniff: Nosar | listen: Lyssnar | eat: Äter | freeze: Stelnar till | curl: Rullar ihop sig | ball: Hoprullad | uncurl: Rullar ut sig
gull: Gråtrut | commonGull: Fiskmås | greatTit: Talgoxe | robin: Rödhake | blackbird: Koltrast | pigeon: Tamduva | woodPigeon: Ringduva | bullfinch: Domherre | waxwing: Sidensvans | plumage.young: Ung | colours.pictures: I bilder | colours.vertices: I hörnen | crow: Kråka | jackdaw: Kaja | magpie: Skata | sparrow: Gråsparv | blueTit: Blåmes | glide: Glidflyger | land: Landar | hop: Hoppar | standing: Står | sitting: Sitter | holding: Håller något | ascending: Klättrar upp | descending: Klättrar ned
beagle: Beagle | labrador: Labrador | dachshund: Tax | whippet: Whippet | spitz: Spets | tricolour: Trefärgad | black-and-tan: Svart och tan | chocolate: Choklad | fawn: Fawn | sleeping: Sover | leather: Läder | distant: Längst bort | drake: Hane | hen: Hona | duckling: Ankunge
walking: Går | swimming: Simmar | dabbling: Letar mat | upended: Dyker | preening: Putsar sig | roosting: Vilar | taking off: Lyfter | flying: Flyger | landing: Landar | shorthair: Korthår | siamese: Siames | british: Brittiskt korthår | maine-coon: Maine coon | norwegian: Norsk skogkatt
persian: Perser | sphynx: Sphynx | kitten: Kattunge | brown-tabby: Brun tigré | brown-tabby-and-white: Brun tigré med vitt | silver-tabby: Silvertigré | red-tabby: Röd tigré | red-tabby-and-white: Röd tigré med vitt | tuxedo: Svart med vitt | grey-and-white: Grå med vitt
calico: Sköldpadda med vitt | sealpoint: Brunmaskad | bluepoint: Blåmaskad | slits: Springor | grooming: Tvättar sig | stalking: Smyger | climbing: Klättrar | carried: Bärs | mug: Mugg | cappuccino: Cappuccino | espresso: Espresso | latte: Latte | ring: Ring | head: Ölskum | crema: Crema
milk: Mjölk | rosetta: Mönster | limeWheel: Limeskiva | orangeSlice: Apelsinskiva | limeTwist: Limeskal | lemonTwist: Citronskal | orangeTwist: Apelsinskal | cherry: Körsbär | berries: Bär | beans: Kaffebönor | brownSugar: Farinsocker
amber: Bärnsten | clear: Klar | olive: Oliv | green: Grön | blue: Blå | gold: Guld | red: Röd | straw: Halmgul | steel: Stål | brass: Mässing | walnut: Valnöt | ivory: Elfenben | teal: Blågrön | black: Svart | white: Vit | copper: Koppar | nickel: Nickel | neutral: Neutral | oxblood: Oxblod
navy: Marinblå | pine: Tallgrön | linen: Linne | sky: Himmelsblå | ochre: Ockra | sage: Salvia | sand: Sand | cream: Gräddvit | greige: Greige | taupe: Mullvad | lightGrey: Ljusgrå | grey: Grå | blueGrey: Blågrå | charcoal: Kolgrå | oak: Ek | moss: Mossa | ink: Bläck | blackBrown: Svartbrun
darkOak: Mörk ek | darkGrey: Mörkgrå | orange: Orange | lilac: Lila | mint: Mint | yellow: Gul | silver: Silver | brown: Brun | lime: Lime | pink: Rosa | purple: Mörklila | sonoma: Sonoma | peach: Persika | mist: Dis | rose: Rosé | midnight: Midnattsblå | smoke: Rökfärgad | chestnut: Fux
hazel: Hassel | porcelain: Porslin | titanium: Titan | auburn: Kastanj | honey: Honung | blond: Blond | followHair: Som håret | dark-green: Mörkgrön | plum: Plommon | light-pink: Ljusrosa | dark-pink: Mörkrosa | coral: Korall | turquoise: Turkos | light-blue: Ljusblå | lavender: Lavendel
khaki: Khaki | rust: Rost | light-grey: Ljusgrå | denim: Denim | nude: Hudfärgad | tortoise: Sköldpadd | crystal: Kristall | velvet: Sammet | mahogany: Mahogny | gilt: Förgylld | enamel: Emalj | creamware: Flintgods | celadon: Celadon
fair: Ljus | tan: Solbränd | golden: Gyllene | bronze: Brons | umber: Umbra | deep: Djup | random: Slumpad | freckled: Fräknig | mottled: Flammig | mature: Mogen | lined: Rynkig | speckled: Prickig | even: Jämn | rugged: Grov | weathered: Väderbiten | sunny: Solig
buzz: Snaggat | cropped: Kortklippt | short: Kort | tousled: Rufsigt | side-parting: Sidbena | combed-back: Bakåtkammat | curly: Lockigt | over-ears: Över öronen | balding: Tunnhårig | pixie: Pixie | curls: Lockar | bob: Page | side-bob: Page med sidbena | loose: Utsläppt | waves: Vågigt
half-up: Halvt uppsatt | high-tail: Hög hästsvans | low-tail: Låg hästsvans | plait: Fläta | top-knot: Knut på huvudet | chignon: Chinjong | stubble: Stubb | moustache: Mustasch | trimmed-moustache: Ansad mustasch | pencil: Tunn mustasch | handlebar: Cykelstyre | goatee: Pipskägg
full-no-moustache: Helskägg utan mustasch | beard.full: Helskägg | felt: Filt med fjäder | felt-plain: Filt | tuft: Filt med tofs | party: Partyhatt | santa: Tomteluva | knit: Stickad mössa | cap: Keps | cap-back: Keps bakfram
stripes: Ränder | checks: Rutor | marl: Melerat | pinstripes: Kritstreck | wide-stripes: Breda ränder | vertical-stripes: Lodräta ränder | gingham: Vichyrutor | tartan: Skotskrutigt | houndstooth: Hundtand | polka-dots: Stora prickar | flowers: Blommor | camouflage: Kamouflage | dots: Prickar
spiral: Spiral | stars: Stjärnor | gores: Kilar | zigzag: Sicksack | aviator: Pilot | over-ear: Över öronen | neck: Runt halsen | studs: Stift | hoops: Ringar | drops: Hängen | pearl-studs: Pärlstift | chain: Kedja | pearls: Pärlor | gold-chain: Guldkedja
left-thumb: Vänster tumme | left-index: Vänster pekfinger | left-middle: Vänster långfinger | left-ring: Vänster ringfinger | left-little: Vänster lillfinger | right-thumb: Höger tumme | right-index: Höger pekfinger | right-middle: Höger långfinger | right-ring: Höger ringfinger
right-little: Höger lillfinger | left-band: Vänster, slätt | left-braided: Vänster, flätat | left-cuff: Vänster, stelt | right-band: Höger, slätt | right-braided: Höger, flätat | right-cuff: Höger, stelt | left-classic: Vänster, klassisk | left-square: Vänster, fyrkantig | left-sport: Vänster, sport
right-classic: Höger, klassisk | right-square: Höger, fyrkantig | right-sport: Höger, sport | t-shirt: T-shirt | tank-top: Linne | long-sleeve: Långärmad tröja | polo: Pikétröja | button-up: Skjorta | roll-neck: Polotröja | hoodie: Huvtröja | christmas-jumper: Jultröja
two-tone: Tvåfärgad | colour-block: Färgfält | rolled: Uppkavlade | elbow: Till armbågen | zip: Dragkedja | jacket: Som jackan | waistcoat: Som västen | tie: Som slipsen | peaked: Spetsiga | wing: Snibbkrage | buttons: Knappar | loop: Ögla | trousers: Byxor | wide: Vida | shorts: Shorts
skirt: Kjol | dress: Klänning | cloth: Tyg | crossed: Korslagda | mascara: Mascara | liner: Eyeliner | mascara-liner: Mascara och eyeliner | strong: Kraftig | trainers: Gymnastikskor | heels: Klackskor | boots: Kängor | sandals: Sandaler | ramp: Ramp | step: Trappsteg | seat: Sits
apart: Isär | left-knee: Vänster ben över | right-knee: Höger ben över | left-ankle: Vänster fotled på knät | right-ankle: Höger fotled på knät | floor: På golvet | left-mug: Mugg i vänster | right-mug: Mugg i höger | humanoid: Människa | live: Levande
jacket.blazer: Kavaj | cushion.plain: Släta | cushion.tufted: Rutsydda | stand.bar: Bar | tie.bow: Fluga | tie.tie: Slips | legs.crossed: Korslagda | hands.brass: Mässing | pose.perch: Sitter | pose.rest: Vilar | pose.walk: Går | waistcoat.peaked: Spetsiga slag | style.plain: Enkel | word.default: Standard | liquid.wine: Vin | shape.beer: Ölflaska
`)

/** What each kind of model is called when it has no name of its own. */
export const kindNames = {
  espresso: 'Espresso machine', grinder: 'Coffee grinder', jug: 'Milk jug', bean: 'Coffee bean', mug: 'Coffee mug', saucer: 'Saucer', spoon: 'Spoon',
  glass: 'Drinking glass', drink: 'Drink in a glass or cup', bottle: 'Bottles and cans', snacks: 'Snacks', shaker: 'Cocktail shaker',
  jigger: 'Double jigger', strainer: 'Cocktail strainer', scoop: 'Ice scoop', corkscrew: 'Corkscrew', coaster: 'Coaster', toolMat: 'Bar mat',
  fridge: 'Drinks fridge', glassShelf: 'Glass shelf', taps: 'Tap tower', bell: 'Reception bell', chalkboard: 'Chalkboard', clock: 'Wall clock',
  lampshade: 'Lampshade', spotlights: 'Spotlights', lamp: 'Lamp', gramophone: 'Gramophone', stool: 'Bar stool', banquette: 'Tufted banquette',
  loungeTable: 'Lounge table', sofa: 'Sofa or armchair', desk: 'Desk', deskChair: 'Desk chair', bookcase: 'Bookcase', cabinet: 'Cabinet',
  wardrobe: 'Wardrobe', chest: 'Chest of drawers', curtain: 'Curtain', secretary: 'Writing cabinet', loftBed: 'Loft bed', bicycle: 'Bicycle',
  escooter: 'E-scooter', belongings: 'Belongings', palm: 'Potted palm', houseplant: 'Houseplant', winter: 'Winter decorations', summer: 'Spring and summer decorations',
  oktoberfest: 'Oktoberfest', newYear: 'New Year decorations', board: 'Timber board', slab: 'Floor or slab', counterFront: 'Counter front',
  cofferedCeiling: 'Coffered ceiling', blaster: 'Foam-dart blaster', blasterGear: 'Dart, bandolier and goggles', lightSabre: 'Light sabre',
  sandToys: 'Sandpit toys', waterfront: 'Waterfront', tree: 'Broadleaf tree', shrub: 'Shrub', hedge: 'Hedge', climber: 'Climbing plant', weeds: 'Weeds', fallenLeaves: 'Fallen leaves', grass: 'Grass and meadow', waterPlants: 'River plants', tracks: 'Tracks in snow and grass', dugTurf: 'Dug-up turf', human: 'Human', child: 'Child', fish: 'Fish', shark: 'Shark',
  pony: 'Pony', mussel: 'Mussel', butterfly: 'Butterfly', hedgehog: 'Hedgehog', earthworm: 'Earthworm', bird: 'Bird', squirrel: 'Squirrel', dog: 'Dog',
  cat: 'Cat', duck: 'Duck'
}
const names = {
  seed: 'Variation', ticks: 'Minute marks', detail: 'Level of detail', meshes: 'Separate parts', motions: 'All movements in the file', shaft: 'In its rack',
  sides: 'Sides around', eyes: 'Eye colour', lit: 'Lit', glow: 'Glow', bare: 'Open bays', colours: 'Colours are kept', by: 'Tracks of', passes: 'Times across', snow: 'Depth of snow', fallen: 'Fallen since', melted: 'Melted since', hours: 'Hours since'
}
const personal = {
  detail: 'Whole figure detail', bottom: 'Lower garment', shoeEU: 'Shoe size (EU)', shoeSize: 'Relative shoe size', shirt: 'Shirt colour', trousers: 'Trouser colour',
  skirt: 'Skirt colour', shoes: 'Shoe colour', pattern: 'Shirt pattern', legs: 'Legs when seated', rest: 'Arm on a surface', grip: 'Width of the grip',
  top: 'Shirt', browLift: 'Raised brows', expressions: 'Live face', skeleton: 'Skeleton for movement', hold: 'Holds', metal: 'Metal of the jewellery', grey: 'Grey hair', neck: 'Neck width'
}
/** What a setting is called. */
export function nameOf(kind, key) {
  const person = kind === 'human' || kind === 'child'
  if (language === 'sv') return settingWords.get((person ? 'human' : kind) + '.' + key) ?? settingWords.get(key) ?? spaced(key)
  return (person ? personal[key] : null) ?? names[key] ?? spaced(key)
}
const spaced = text => { const plain = String(text).replace(/(?<=.)[A-Z]/g, c => ' ' + c.toLowerCase()).replaceAll('-', ' '); return plain.charAt(0).toUpperCase() + plain.slice(1) }
const called = { 't-shirt': 'T-shirt', followHair: 'As the hair', auto: 'Automatic', style: 'As the style', jacket: 'As the jacket', waistcoat: 'As the waistcoat', tie: 'As the tie', match: 'The same' }
/** What a choice is called. key is the setting it belongs to, and kind the model, where one word means two things. */
export const choiceName = (value, key, kind) => language === 'sv' ? choiceWords.get(kind + '.' + key + '.' + value) ?? choiceWords.get(key + '.' + value) ?? choiceWords.get(String(value)) ?? String(value) : called[value] ?? spaced(value)


/** What a kind of model is called when it has no name of its own. */
export const kindName = kind => (language === 'sv' ? kindWords.get(kind) : kindNames[kind]) ?? kind

/** en or sv: what was chosen in the menu, or else the first of the browser's languages that is one of them. */
export let language = 'en'
export function speak(next) { language = next === 'sv' ? 'sv' : 'en' }
if (typeof document !== 'undefined') {
  let chosen
  try { chosen = localStorage.getItem('language') } catch { /* Without storage the browser chooses. */ }
  speak(chosen ?? navigator.languages.map(tag => tag.slice(0, 2)).find(tag => tag === 'en' || tag === 'sv'))
}

/** A phrase in the language of the page, with {0} and {1} filled in. What follows | tells apart two meanings of one English word. */
export function t(text, ...filled) {
  let said = text.split('|')[0]
  if (language === 'sv') {
    if (!phrases.has(text)) console.warn('No Swedish for ' + text)
    said = phrases.get(text) ?? said
  }
  return said.replace(/\{(\d)\}/g, (_, i) => filled[i])
}
/** A name that may end with a number, such as Drawer 3. One that a file brings along is left as it is. */
export function numbered(name) {
  const [, word, number] = /^(.*?)( \d+)?$/.exec(name)
  return phrases.has(name) ? t(name) : phrases.has(word) ? t(word) + (number ?? '') : name
}
export const decimal = number => language === 'sv' ? String(number).replace('.', ',') : String(number)

/** Puts the page itself into Swedish, where that is the language. */
export function translatePage() {
  document.documentElement.lang = language
  if (language !== 'sv') return
  const say = text => { const plain = text.trim().replace(/\s+/g, ' '); return phrases.has(plain) ? text.replace(text.trim(), () => phrases.get(plain)) : text }
  document.title = say(document.title)
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) walker.currentNode.data = say(walker.currentNode.data)
  for (const name of ['title', 'aria-label', 'placeholder', 'data-label']) for (const node of document.querySelectorAll(`[${name}]`)) node.setAttribute(name, say(node.getAttribute(name)))
}
