export interface SteamUserResponse {
    gamesArePrivate: boolean;
    ownsGame: boolean;
}

export interface SteamReply {
    name: string,
    header_image: string
}

export async function ownsGame(steamId: string, appId: string): Promise<SteamUserResponse> {
    const params = new URLSearchParams({
        key: process.env.STEAM_API_KEY!,
        steamid: steamId,
        include_played_free_games: 'true'
    });

    const res = await fetch(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?${params}`);

    if (!res.ok) {
        throw new Error(`HTTP error: ${res.status}`);
    }

    const data = await res.json();
    const games: { appid: number }[] | undefined = data.response?.games;
    

    if (!Array.isArray(games)) { return { gamesArePrivate: true, ownsGame: false } }

    return {
        gamesArePrivate: false,
        ownsGame: games.some((game) => game.appid === Number(appId)),
    };

}

export async function getSteamName(appId: string): Promise<SteamReply | null> {
    try {
        const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}`)
        if (!res.ok) return null;

        const json = (await res.json()) as Record<
            string,
            { success: boolean; data?: { name?: string, header_image: string } }
        >;

        const entry = json[appId];
        return entry?.success && entry.data?.name && entry.data?.header_image ? {name: entry.data.name, header_image: entry.data.header_image} : null;
    } catch {
        return null;
    }
}

export async function getSteamAge(steamId: string): Promise<Number> {
    const params = new URLSearchParams({
        key: process.env.STEAM_API_KEY!,
        steamids: steamId
    });

    const res = await fetch(`https://api.steampowered.com/IPlayerService/GetPlayerSummaries/v0002/?${params}`);

    if (!res.ok) {
        throw new Error(`HTTP error: ${res.status}`);
    }

    const data = await res.json();

    return data.response.players[0].timecreated;
}