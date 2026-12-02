import axios from "axios";
import iconv from "iconv-lite";

import logger from "./logger";

interface FideStep {
  blitz_games: null | number;
  blitz_rtng: null | number;
  country: string;
  date_2: string;
  id_number: null | number;
  name: string;
  period_games: null | number;
  rapid_games: null | number;
  rapid_rtng: null | number;
  rating: null | number;
}

interface PlayerDetails {
  fide_id: string;
  id: string;
  kat: string;
  name: string;
}

interface RawFideStep {
  blitz_games: null | string;
  blitz_rtng: null | string;
  country: string;
  date_2: string;
  id_number: null | string;
  name: string;
  period_games: null | string;
  rapid_games: null | string;
  rapid_rtng: null | string;
  rating: null | string;
}

interface Resources {
  crData: (name: string) => Promise<PlayerDetails[]>;
  fideTimeSeries: (fideId: string) => Promise<FideStep[]>;
}

const toNumber = (value: null | string): null | number => {
  if (value === null || value.trim() === "") {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const parseDate = (value: string): Date => {
  const match = /^(\d{4})-([A-Z][a-z]{2})$/.exec(value);

  if (!match) {
    throw new Error(`Invalid FIDE date format: ${value}`);
  }

  const year = Number(match[1]);
  const month = MONTHS.indexOf(match[2]);

  if (month === -1) {
    throw new Error(`Invalid FIDE month: ${value}`);
  }

  return new Date(Date.UTC(year, month, 1));
};

const RESOURCES: Resources = {
  async crData(name: string): Promise<PlayerDetails[]> {
    try {
      const response = await axios.post(
        // eslint-disable-next-line sonarjs/no-clear-text-protocols, unicorn/prefer-https
        "http://www.cr-pzszach.pl/ew/viewpage.php?page_id=3",
        new URLSearchParams({
          szukaj: "szukaj",
          typ_szukania: "szukaj_czlonka",
          wyszukiwany_ciag: name,
        }),
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          responseType: "arraybuffer",
        },
      );

      const buffer = Buffer.from(response.data);
      const body = iconv.decode(buffer, "iso-8859-2");

      const pattern =
        /<tr><td[^\n\r>\u2028\u2029]*>.*<\/td>.*pers_id.*<td[^\n\r>\u2028\u2029]*>.*<\/td><\/tr>/gi;
      const matches: null | string[] = body.match(pattern);

      if (!matches) {
        return [];
      }

      if (matches) {
        const dirt = /<\/?t[dr]>|<a [\w"&.=?]+>|<sup>.*<\/sup>|<\/a>/gi;
        // eslint-disable-next-line regexp/no-obscure-range, sonarjs/duplicates-in-character-class
        const spliRegex = /<td [\w "&-:;=?]+>/i;

        const playersDetails: PlayerDetails[] = matches
          .filter(Boolean)
          .map((match) => {
            const cleanedMatch = match.replaceAll(dirt, "");
            const playerData = cleanedMatch.split(spliRegex).slice(1);
            return {
              fide_id: playerData[3],
              id: playerData[1],
              kat: playerData[2],
              name: playerData[5],
            };
          });

        return playersDetails;
      } else {
        return [];
      }
    } catch (error) {
      logger.error(
        { error },
        "Error fetching player details from cr-pzszach.pl",
      );
      return [];
    }
  },
  async fideTimeSeries(fideId: string): Promise<FideStep[]> {
    const response = await axios.get<RawFideStep[]>(
      `https://ratings.fide.com/a_chart_data.phtml?event=${fideId}&period=0`,
      {
        headers: {
          "X-Requested-With": "XMLHttpRequest",
        },
      },
    );

    if (!Array.isArray(response.data)) {
      throw new TypeError("Invalid FIDE response");
    }

    const data: FideStep[] = response.data.map((step) => {
      const date = parseDate(step.date_2);
      return {
        ...step,
        blitz_games: toNumber(step.blitz_games),
        blitz_rtng: toNumber(step.blitz_rtng),
        date_2: `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
        id_number: toNumber(step.id_number),
        period_games: toNumber(step.period_games),
        rapid_games: toNumber(step.rapid_games),
        rapid_rtng: toNumber(step.rapid_rtng),
        rating: toNumber(step.rating),
      };
    });
    return data;
  },
};

export default RESOURCES;
