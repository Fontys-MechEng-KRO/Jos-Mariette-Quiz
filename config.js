/**
 * Configuratie voor de Jubileumquiz van Jos & Mariette
 *
 * De Supabase-gegevens hieronder zijn alvast overgenomen uit je bestaande
 * Supabase-project (van het kerstdiner).
 *
 * Zodra je eenmalig het bestand `supabase_setup.sql` hebt uitgevoerd in
 * Supabase (SQL Editor -> Run), worden alle vragen van iedereen automatisch
 * live gedeeld! Zolang de tabel nog niet bestaat, valt de site automatisch
 * terug op lokale browser-opslag zodat je hem direct kunt testen.
 */
window.QUIZ_CONFIG = {
  TITLE: "De Grote Jos & Mariette Quiz",
  SUBTITLE: "Herinneringen van vroeger tot nu",
  COUPLE_NAMES: {
    jos: "Jos",
    mariette: "Mariette"
  },

  // Je Supabase-project (Jos-Mariette-Quiz)
  SUPABASE_URL: "https://oovjzazyexeadafswemh.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_xI1VhzC81ubnnyJ528RisA_6q-EsPDU",
  SUPABASE_TABLE: "jubileum_quiz_questions",

  // De vier rondes (pas namen of omschrijvingen gerust aan)
  ROUNDS: [
    {
      number: 1,
      shortName: "Ronde 1",
      title: "De Vroege Jaren",
      subtitle: "Vóór de kinderen geboren waren",
      description: "Terug naar het begin: verkering, trouwen en de eerste jaren samen van Jos & Mariette.",
      hasAnswer: true,
      hasTargetPerson: false,
      accent: "round-1"
    },
    {
      number: 2,
      shortName: "Ronde 2",
      title: "De Kinderjaren",
      subtitle: "Over ons en wat we samen meemaakten",
      description: "Herinneringen uit de tijd met de kinderen thuis: vakanties, streken en mooie momenten.",
      hasAnswer: true,
      hasTargetPerson: false,
      accent: "round-2"
    },
    {
      number: 3,
      shortName: "Ronde 3",
      title: "De Gouden Opa & Oma-jaren",
      subtitle: "Bedacht door de kleinkinderen",
      description: "De jaren als opa en oma — vragen rechtstreeks van de kleinkinderen!",
      hasAnswer: true,
      hasTargetPerson: false,
      accent: "round-3"
    },
    {
      number: 4,
      shortName: "Ronde 4",
      title: "Wie kent wie het best?",
      subtitle: "Hoe goed kennen jullie elkaar door en door?",
      description: "Geen vast antwoord: Jos of Mariette schrijft het eigen antwoord op, en de ander moet raden wat er is opgeschreven!",
      hasAnswer: false,
      hasTargetPerson: true,
      accent: "round-4"
    }
  ]
};
