// Swedish names. Each saved model has one by the name of its file, followed by other words for it.
// A word that is part of a longer one stands by itself too, since "stol" is also the end of "pistol".
const saved = `
clock: Mässingsklocka, klocka väggklocka ur
walnut: Valnötsklocka, klocka väggklocka ur
woman: Kvinna, tjej dam människa
alpine: Man med tyrolerhatt, hatt människa
checked-shirt: Rutig skjorta, skjorta människa
walker: Gående person, man människa
older-man: Äldre man, gubbe farfar människa
child: Barn, unge människa
blazer: Kavaj, man kostym människa
waistcoat: Väst, man servitör människa
shark-skeleton: Hajskelett, haj skelett fisk
shark: Grå haj, hajar fisk
pony: Brun ponny, häst
mussel: Målarmussla, mussla
butterfly: Påfågelöga, fjäril insekt
brimstone: Citronfjäril, fjäril insekt
common-blue: Puktörneblåvinge, fjäril insekt blåvinge
hedgehog: Igelkott
hedgehog-ball: Hoprullad igelkott, boll
hedgehog-juvenile: Ung igelkott, igelkottunge unge
hedgehog-nestling: Igelkottunge, igelkott unge
hedgehog-newborn: Nyfödd igelkott, igelkottunge unge
earthworm: Daggmask, mask
sand-spade: Sandspade, spade skyffel leksak
sand-rake: Sandkratta, kratta leksak
sand-bucket: Sandhink, hink leksak
sand-sieve: Sandsil, sil sikt leksak
sand-star: Sandform stjärna, stjärna form leksak
sand-fish: Sandform fisk, form leksak
sand-heart: Sandform hjärta, hjärta form leksak
river-summer: Å med vass och näckrosor, strandväxter vatten natur sommar
river-winter: Å på vintern, vass strandväxter natur
river-lilies: Näckrosor och vattenväxter, vatten blommor natur
river-reeds: Vass på hösten, strandväxter vatten natur
river-iris: Gul svärdslilja vid vattnet, iris blommor strandväxter natur
grass-lawn: Gräsmatta med tusensköna och klöver, gräs blommor natur
grass-meadow: Sommaräng, äng gräs blommor natur
grass-spring: Äng på våren, äng gräs hundkäx maskros blommor vår natur
grass-long: Högt gräs, gräs natur
grass-pasture: Betad hage, gräs bete hage natur
tracks-boots: Kängspår i snö, fotspår skospår vinter
tracks-bicycle: Cykelspår i snö, däckspår hjulspår vinter
tracks-cat: Kattspår i snö, tassavtryck vinter
tracks-thaw: Fotspår i smältande snö, tö tövär vinter
tracks-path: Upptrampad stig i våt gräsmatta, lera stig gräs
tracks-long: Väg genom högt gräs, nedtrampat fotspår
tree-maple: Lönn, träd lövträd natur
tree-linden: Lind, träd lövträd natur
tree-oak: Ek, träd lövträd natur
tree-birch: Björk på hösten, björk träd lövträd höst natur
tree-weeping-birch: Hängbjörk, björk träd lövträd natur
tree-willow: Hängpil, pil träd lövträd natur å
tree-cherry: Körsbärsträd i blom, körsbär träd blommor vår natur
tree-bare: Ek på vintern, ek träd vinter kal natur
hedge-box: Klippt buxbomshäck, buxbom häck vintergrön
hedge-privet: Ligusterhäck vid en uteplats, liguster häck trädgård
hedge-beech: Bokhäck i snö, bok häck vinter
shrub-hazel: Hassel, buske natur
shrub-dogwood: Kornell på vintern, korallkornell buske vinter kal natur
shrub-spirea: Spirea i blom, buske blommor häck trädgård
shrub-barberry: Röd berberis, buske häck trädgård
shrub-rhododendron: Rododendron i blom, buske blommor städsegrön trädgård
shrub-young-birch: Unga björkar, sly björk buske natur
shrub-young-aspen: Unga aspar på hösten, sly asp buske höst natur
shrub-sallow: Sälg med videkissar, sly vide buske vår natur
shrub-bramble: Björnbärssnår, taggar buske natur
shrub-raspberry: Vilda hallon, hallonsnår buske natur
fallen-leaves: Höstlöv på marken, löv höst natur
fallen-maple: Lönnlöv på marken, löv lönn höst natur
weeds-nettles: Brännässlor, nässlor ogräs natur
weeds-fence: Ogräs vid ett staket, nässlor tistel gråbo natur
weeds-winter: Torra stjälkar på vintern, ogräs vinter natur
weeds-gravel: Ogräs i grus, maskros groblad vår natur
climber-wisteria: Blåregn på pergola, klätterväxt blommor lila trädgård
climber-creeper: Vildvin på hösten, klätterväxt röd höst pergola trädgård
climber-hydrangea: Klätterhortensia på vägg, klätterväxt blommor vit vägg trädgård
climber-ivy: Murgröna på påle, klätterväxt städsegrön trädgård
dug-turf: Uppgrävd grästorva, gräs jord hål torva
perch: Abborre, fisk
trout: Hängande öring, fisk forell
gull: Glidande gråtrut, fågel mås trut
magpie: Sittande skata, fågel
hooded-crow: Gående kråka, fågel
house-sparrow: Gråsparv, fågel
blue-tit: Blåmes, fågel mes
robin: Rödhake, fågel
blackbird-hen: Koltrasthona, fågel trast
bullfinch: Domherre, fågel
pigeon: Landande tamduva, fågel stadsduva
squirrel: Ekorre
beagle: Beagle, hund
sleeping-spitz: Sovande spets, hund
mallard-drake: Gräsand hane, and anka fågel
mallard-hen: Gräsand hona, and anka fågel
duckling: Ankunge, and anka fågel unge
mallard-flying: Flygande gräsand, and anka fågel
tabby-cat: Tigrerad katt, huskatt
sleeping-maine-coon: Sovande maine coon, katt
kitten: Kattunge, katt unge
blaster-pistol: Skumpilspistol, pistol leksaksvapen leksak
blaster-drum: Skumpilsrevolver, revolver pistol leksaksvapen leksak
blaster-long: Skumpilsgevär, gevär leksaksvapen leksak
foam-dart: Skumpil, pil leksak
dart-bandolier: Bandolär för skumpilar, leksak
toy-goggles: Leksaksglasögon, skyddsglasögon glasögon leksak
light-sabre: Ljussabel, lasersvärd svärd leksak
goblet: Ölglas på fot, glas pokal
irish: Irish coffee-glas, glas kaffeglas
beer-mug: Ölsejdel, sejdel glas ölglas
coupe: Champagneskål, glas coupeglas cocktailglas
board: Väderbiten bräda, planka
shaker: Cocktailshaker
jigger: Dubbelt spritmått, mått
bottle: Ölflaska, flaska
mug: Kaffemugg, mugg kopp
cappuccino: Cappuccinokopp, kopp kaffekopp
saucer: Cappuccinofat, fat tefat kaffefat
mixing: Blandningsglas, glas rörglas
dash: Bitterflaska, flaska
triangular-bottle: Whiskyflaska, flaska
shelf-bottle: Hyllflaska, flaska
bar-spoon: Barsked, sked
strainer: Cocktailsil, sil
scoop: Isskopa, skopa
corkscrew: Korkskruv, vinöppnare
corkscrew-rack: Korkskruv i arbete, vinöppnare
coaster: Vått ölunderlägg, underlägg glasunderlägg
tool-mat: Barmatta med verktyg, matta
spoon: Tesked, sked
fridge: Dryckeskyl, kyl kylskåp
glass-shelf: Glashylla, hylla
lamp: Opalpendel, lampa taklampa pendel
lampshade: Kopparklädd lampskärm, lampa taklampa skärm
spotlights: Spotlightskena, lampa taklampa spotlight
taps: Öltorn, kran öltapp ölkran
espresso: Espressomaskin, kaffemaskin maskin
grinder: Kaffekvarn, kvarn
jug: Mjölkkanna, kanna
bean: Kaffeböna, böna
stool: Barstol, stol pall barpall
banquette: Häftad väggsoffa, soffa bänk
lounge-table: Loungebord, bord soffbord
sofa: Soffa med schäslong, schäslong divan
armchair: Fåtölj, stol
ferry: Skärgårdsbåt, båt färja fartyg
harbour: Hamn på kvällen, båtar vatten
laid-jacket: Kavaj över ryggstöd, jacka
belongings: Handväska i läder, väska
wardrobe: Öppen garderob, kläder skåp
bookcase: Stegbokhylla, bokhylla hylla
cabinet: Skåp med skjutdörrar, vitrinskåp
sideboard: Skänk i ek, sideboard skåp
open-sideboard: Skänk med öppet fack, sideboard skåp mediebänk
drawer-sideboard: Skänk med lådor, sideboard skåp
display-cabinet: Vitrinskåp, skåp vitrin
desk: Enkelt skrivbord, bord arbetsbord
desk-chair: Skrivbordsstol med skal, stol kontorsstol
bedside-chest: Sängbord, byrå nattduksbord bord
tv-bench: Tv-bänk i ek, bänk mediebänk byrå
seven-drawers: Byrå med sju lådor, lådor
lace-curtain: Spetsgardiner, gardin gardiner fönster
bicycle: Stadscykel, cykel herrcykel
bicycle-basket: Damcykel med korg, cykel
escooter: Elsparkcykel, sparkcykel elscooter
secretary: Sekretär, skrivskåp skrivbord skåp
secretary-computer: Datorskåp, sekretär skrivbord skåp dator
loft-bed: Loftsäng, säng våningssäng
loft-bed-furnished: Möblerad loftsäng, säng våningssäng skrivbord
stein: Ölstånka med lock, stånka sejdel
balloons: Nyårsballonger, ballong ballonger
maypole: Midsommarstång, majstång
wreath: Grankrans, krans julkrans
gramophone: Trattgrammofon, grammofon skivspelare
bell: Receptionsklocka, ringklocka bordsklocka
chalkboard: Griffeltavla, tavla svarttavla skylt
crisps: Skål med chips
pretzels: Saltkringlor på ställ, kringla kringlor
crayfish: Kräftor och dill, kräfta
pelargonium: Pelargon, krukväxt blomma växt
orchid: Orkidé, krukväxt brudorkidé blomma växt
african-violet: Saintpaulia, krukväxt blomma växt
cactus: Kaktus, krukväxt växt
ivy: Murgröna över en hylla, krukväxt hängväxt växt
basil: Basilika, krukväxt krydda ört växt
monstera: Monstera, krukväxt växt
pothos: Gullranka, krukväxt hängväxt växt
fern: Ormbunke, krukväxt spjutbräken växt
olive-pot: Olivträd i kruka, krukväxt växt
zz-plant: Zamiakalla, krukväxt garderobsblomma växt
agave: Agave, krukväxt suckulent växt
banana-plant: Bananplanta, krukväxt banan växt
yucca: Yucca, krukväxt yuccapalm palmlilja växt
windmill-palm: Solfjäderspalm, krukväxt palm växt
palm: Krukpalm, palm växt krukväxt
beer: Öl
whisky: Whisky med is
long-drink: Longdrink med lime, drink grogg
irish-coffee: Irish coffee med grädde, kaffe
cappuccino-rosetta: Cappuccino med mönster, kaffe
herringbone: Fiskbensparkett, parkett golv
marble: Marmorskiva, skiva
counter-top: Bardisk i trä, bänkskiva skiva
counter-front: Barfront, bardisk front
ceiling: Kassettak, innertak tak
`
/** The Swedish names by file: { name, words }. */
export const swedish = Object.fromEntries(saved.trim().split('\n').map(line => {
  const [, file, name, words = ''] = line.match(/^([\w-]+): ([^,]+)(?:, (.+))?$/)
  return [file, { name, words }]
}))

/** Words that mean any of several others: what things are made of, colours and groups, in both languages. */
const same = `
wood wooden timber trä ved: wood walnut oak beech pine birch plank parquet
metal metall: brass steel copper iron chrome aluminium
mässing: brass
stål: steel
koppar: copper
valnöt: walnut
ek: oak
furu: pine
läder skinn: leather
glas: glass
keramik porslin: ceramic
marmor: marble
svart: black charcoal
vit: white
röd: red wine
blå: blue navy teal
grön: green
gul: yellow ochre
brun: brown tan
grå: grey charcoal
rosa: pink
kaffe: coffee
öl: beer
jul: christmas
nyår: new-year
midsommar: midsummer
kräftskiva: crayfish
möbel möbler: furniture
belysning ljus: lighting
förvaring: storage
golv: flooring
sittplats sittmöbel: seating
djur: animals
leksak leksaker: toy toys
människa människor folk: people
fordon: vehicles
växt växter: plants
kök: kitchen
trädgård: garden
snack snacks: snacks
`
export const meanings = same.trim().split('\n').map(line => line.split(': '))
