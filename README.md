<p align="center">
  <img src="site/icones/icone-512.png" width="96" alt="Logo Vitrine">
</p>

<h1 align="center">Vitrine</h1>

<p align="center">
  Regarde les articles d'un vendeur Weidian ou Taobao, avec les prix en euros,<br>
  sur ton PC et sur ton iPhone.
</p>

<p align="center">
  <a href="https://github.com/Pa2Claude/Vitrine/releases/latest/download/Installer-Vitrine.cmd"><img src="https://img.shields.io/badge/T%C3%A9l%C3%A9charger_pour_Windows-e0244f?style=for-the-badge" alt="Télécharger pour Windows" height="44"></a>
</p>

<p align="center">
  <img src="images/boutique.webp" alt="La boutique d'un vendeur dans Vitrine : photos, prix en euros, filtres et boutons Kakobuy">
</p>

<p align="center">
  <img src="images/telephone-accueil.webp" width="32%" alt="L'accueil sur iPhone, avec les vendeurs enregistrés">
  <img src="images/telephone-boutique.webp" width="32%" alt="Une boutique sur iPhone">
  <img src="images/telephone-wishlist.webp" width="32%" alt="La wishlist sur iPhone, en version claire">
</p>

<p align="center"><sub>Les images de cette page montrent une démonstration : vendeurs, vêtements et prix sont inventés.</sub></p>

## Ce que fait Vitrine

- **Un lien ou un nom suffit.** Colle un lien Weidian, Taobao, 1688, Yupoo ou Kakobuy, ou tape le nom du vendeur. Si personne ne porte ce nom, Vitrine propose les plus proches.
- **Un nom en chinois ?** Mets une capture d'écran : Vitrine lit le nom du vendeur et cherche sa boutique.
- **Tout en euros**, avec le taux du jour.
- **Des filtres** par marque, par prix et par type de vêtement.
- **Les nouveautés et les baisses de prix** de tes vendeurs, dès l'accueil.
- **Une wishlist** avec des étoiles et des notes, et des favoris pour les vendeurs comme pour les articles.
- **Kakobuy en un clic** : le lien de l'article est copié et Kakobuy s'ouvre.
- **Sur iPhone aussi**, quand il est sur le même Wi-Fi que le PC.

## Installer

Il faut Windows 10 ou 11. Le mot de passe administrateur n'est pas nécessaire.

1. Télécharge [Installer-Vitrine.cmd](https://github.com/Pa2Claude/Vitrine/releases/latest/download/Installer-Vitrine.cmd).
   Si le navigateur hésite, choisis « Conserver ».
2. Double-clique dessus.
   Si Windows demande confirmation, clique sur « Exécuter », ou sur « Informations complémentaires » puis « Exécuter quand même ».
3. C'est tout. Vitrine s'ouvre dans ton navigateur, et une icône « Vitrine » apparaît sur le Bureau.

La première fois, il télécharge environ 70 Mo : Vitrine, et Node.js s'il n'est pas déjà sur le PC. Tout va dans le dossier `Vitrine` de ton compte Windows.

<details>
<summary>Windows bloque le fichier ?</summary>

Appuie sur la touche Windows, tape `cmd`, puis Entrée. Colle cette ligne dans la fenêtre noire et appuie sur Entrée :

```bat
curl -Lo "%TEMP%\vitrine.cmd" https://github.com/Pa2Claude/Vitrine/releases/latest/download/Installer-Vitrine.cmd && "%TEMP%\vitrine.cmd"
```

</details>

Pour ouvrir Vitrine ensuite, double-clique sur l'icône. Une fenêtre noire reste ouverte : c'est elle qui fait marcher le site. Tu peux la réduire, et la fermer quand tu as fini.

## Mises à jour

Il n'y a rien à faire. Chaque fois que tu l'ouvres, Vitrine regarde si cette page a une version plus récente et prend seulement ce qui a changé. Sans Internet, ou si un fichier arrive mal, la version déjà installée s'ouvre.

Si un jour Vitrine ne s'ouvre plus, relance l'installateur : il remet tous les fichiers à neuf, sans toucher à tes données.

## Sur plusieurs PC

Installe Vitrine sur chaque PC : ils auront tous la dernière version.

Tes vendeurs, tes favoris et ta wishlist restent sur le PC où tu les as ajoutés. Pour les emporter, ouvre **Réglages**, puis **Sur tes autres PC** : « Enregistrer mes données » crée un fichier, et « Ajouter un fichier » le reprend sur l'autre PC, sans effacer ce qui s'y trouve.

## Vie privée

- Tes vendeurs, tes favoris et ta wishlist sont dans le dossier `donnees`, sur ton PC. Ils ne sont jamais envoyés ici, et les mises à jour n'y touchent pas.
- Tes captures d'écran sont lues sur ton PC.
- Il n'y a ni compte, ni publicité, ni statistiques.
- Pour marcher, Vitrine demande les boutiques à Weidian, à Taobao et à des sites qui les affichent, les traductions à MyMemory, le taux de change à Frankfurter ou ExchangeRate-API, et les mises à jour à GitHub.
- Le site répond seulement à ton PC. L'accès depuis un téléphone est fermé au départ. Quand tu l'actives, chaque téléphone reçoit sa propre clé, que tu peux lui retirer. Cette liaison passe par ton Wi-Fi et n'est pas chiffrée : active-la chez toi, pas sur un Wi-Fi public.

## Désinstaller

Ferme la fenêtre noire, puis supprime le dossier `Vitrine` de ton compte Windows et l'icône du Bureau. Le dossier contient aussi tes données.

## Pour les curieux

Vitrine est écrit en JavaScript, sans aucune dépendance à installer. Il faut [Node.js](https://nodejs.org) 22.15 ou plus récent.

```powershell
npm start
```

```powershell
npm test
```

| Dossier | Rôle |
|---|---|
| `serveur/` | Lit les boutiques, garde tes données, traduit, convertit les prix et fait les mises à jour |
| `serveur/lecteur/` | Lit le texte des captures d'écran, sans Internet |
| `site/` | Les pages que tu vois |
| `tests/` | Vérifie tout ça avec un faux Internet et des vendeurs inventés |

Une modification envoyée sur la branche `main` arrive sur tous les PC à leur prochaine ouverture de Vitrine.

## Crédits

La lecture des captures utilise les modèles [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) et [ONNX Runtime](https://github.com/microsoft/onnxruntime). Le QR code vient de [QRCode for JavaScript](https://github.com/kazuhikoarase/qrcode-generator). Leurs licences sont dans [serveur/LICENCES.txt](serveur/LICENCES.txt).

Vitrine est un projet personnel, sans lien avec Weidian, Taobao, 1688, Yupoo ou Kakobuy.
