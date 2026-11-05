import { Directory, File, Paths } from 'expo-file-system';

import { env } from '@/core/config/env';

/**
 * LE BON DE RÉSERVATION VIENT DU SERVEUR (20/10/2026).
 *
 * Il était composé ici, en HTML, pendant que `resaflutter` le composait en Dart : deux maquettes
 * écrites séparément pour un seul papier — celui que le client présente au guichet pour retirer sa
 * place. Rien ne garantissait qu'elles disent la même chose, et la gare n'avait aucun moyen de
 * savoir laquelle elle avait sous les yeux.
 *
 * `GET /api/reservation/bon` réutilise le MÊME provider que l'écran de suivi : mêmes paramètres
 * (`slug`, `code`, `contact`), mêmes droits, même donnée. Pas de jeton : cette API est celle des
 * voyageurs, qui n'ont pas de compte — l'accès est tenu par le couple code + contact.
 *
 * !! LE GÉNÉRATEUR LOCAL RESTE, comme REPLI (`voucher.ts`). Le client peut vouloir rouvrir son bon
 *    dans une zone sans réseau ; mieux vaut alors un bon composé ici qu'un message d'échec. On rend
 *    `null` pour le dire à l'appelant, qui décide.
 *
 * !! API `expo-file-system` v57 : `File` + `file.write()`, et NON les anciennes fonctions
 *    `writeAsStringAsync` — importées depuis l'entrée principale, elles lèvent à l'exécution. Le
 *    flux est écrit en `Uint8Array`, que `write()` accepte directement : pas de détour par le
 *    base64, donc pas de conversion à écrire ni de mémoire doublée.
 */
export async function telechargerBon(
  code: string,
  contact: string | null | undefined,
): Promise<string | null> {
  const parametres = new URLSearchParams({
    slug: env.companySlug,
    code,
    contact: contact ?? '',
  });

  const url = `${env.apiBaseUrl}${env.reservationApiPrefix}/bon?${parametres.toString()}`;

  let octets: Uint8Array;
  try {
    const reponse = await fetch(url);

    /*
      Un refus du serveur n'est PAS un cas de repli : composer un bon local en réponse à un 403
      reviendrait à remettre au client le papier que le serveur vient de refuser. Seule une panne
      de réseau — `fetch` qui lève — fait retomber sur le générateur local.
    */
    if (!reponse.ok) {
      throw new Error(`Le serveur a refusé le bon (${reponse.status}).`);
    }

    octets = new Uint8Array(await reponse.arrayBuffer());
  } catch (erreur) {
    if (erreur instanceof TypeError) {
      return null; // pas de réseau : l'appelant composera le bon lui-même
    }

    throw erreur;
  }

  /*
    Un PDF commence par « %PDF ». Sans ce contrôle, une page d'erreur ou une réponse tronquée
    partirait au partage comme un document : le client verrait s'ouvrir un fichier illisible sans
    savoir d'où il vient.
  */
  if (octets.length < 4 || octets[0] !== 0x25 || octets[1] !== 0x50 || octets[2] !== 0x44 || octets[3] !== 0x46) {
    return null;
  }

  const dossier = new Directory(Paths.cache, 'bons');
  if (!dossier.exists) {
    dossier.create({ intermediates: true });
  }

  const fichier = new File(dossier, `bon-${code}.pdf`);
  fichier.create({ overwrite: true });
  fichier.write(octets);

  return fichier.uri;
}
