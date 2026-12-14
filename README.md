# Xcode voor Stellar Studio

Xcode-projecten bouwen, starten, testen en archiveren, uploaden naar App Store Connect, en je eigen simulators bedienen vanuit Stellar Studio, elk in een eigen paneel.

## Installeren

Open **Extensies** in Stellar Studio, zoek **Xcode** van **Ster-Software** en kies **Installeren**. Dit is de opvolger van de losse iOS Simulator-extensie; verwijder die oude extensie om dubbele simulatorbediening te voorkomen.

Voor handmatige installatie: pak het bronarchief van een release uit in `~/.stellar/extensions/@ster-software/xcode/`, met `manifest.json` direct in die map.

## Gebruik

Open een map met een `.xcodeproj` of `.xcworkspace` en klik op het Xcode-icoon. Bovenaan de zijbalk kies je, zoals in de werkbalk van Xcode, het project, scheme, de configuratie en het team, en de bestemming, met eronder knoppen voor Run, Build, Test, Clean en Archive. Verder toont de zijbalk je simulators en apparaten, en de archives met uploaden. Opdrachten draaien in Stellar-terminals; hun uitslag verschijnt ook in de statusbalk.

De sectie **Devices** is een apparaatbeheer zoals in de Android-extensie: je eigen simulators (dezelfde als in Xcode) en de echte apparaten die Xcode bereikt. Een klik start een simulator in een eigen paneel, met het live scherm, Home, Vergrendelen, Licht/Donker en het log ernaast; er kunnen er meerdere tegelijk draaien, voor alle projecten en vensters samen. Met **+** maak je een nieuwe simulator (model, OS-versie, naam); ontbreekt de OS-versie, dan wordt de nieuwste eerst gedownload. Een simulator die Stellar startte gaat tien minuten nadat zijn paneel dicht is uit; een simulator die Xcode startte blijft aan. De eerste keer installeert de zijbalk of het paneel idb in `~/.stellar/sim-bridge/`.

Agents krijgen de MCP-tools `xcode_projects` en `xcode_run`, en voor simulators `xcode_devices`, `xcode_simulator`, `xcode_screenshot`, `xcode_ui`, `xcode_tap`, `xcode_swipe`, `xcode_type`, `xcode_key` en `xcode_logs`. Met `/xcode` krijgt een agent uitleg over dit alles. In een chat start `/xcode-build` een build en zet de uitslag in het gesprek. De extensie levert ook de automatiseringstrigger **Een Xcode-actie is klaar**.

## Vereisten en toegang

Stellar Studio 2.0.4 of nieuwer, macOS en Xcode met de gewenste SDK's. De simulatorpanelen vereisen een Apple silicon-Mac. Voor uploaden zijn de juiste signing- en App Store Connect-instellingen nodig.

De extensie gebruikt bestanden, processen en netwerk: Xcode-opdrachten, projectbestanden, de lokale simulatorbridge en downloads voor de bridge. Toegangsrechten zijn informatief; extensies draaien met de rechten van Stellar.

Broncode: https://github.com/Ster-Software/stellar-xcode
