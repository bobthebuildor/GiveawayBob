import { REST, Routes } from 'discord.js';
import dotenv from 'dotenv';
import * as giveawayCommand from './commands/giveaway';
import * as linkSteamCommand from './commands/linkSteam';
import * as restrictionCommand from './commands/restriction';
import * as linkSteamChannelCommand from './commands/linkSteamChannel';
import * as wipeDatabaseCommand from './commands/wipeDatabase';
import * as userCommand from './commands/user';

dotenv.config();

const token = process.env.DISCORD_BOT_TOKEN;
const appId = process.env.DISCORD_APP_ID;

if (!token || !appId) {
    console.error('Missing DISCORD_BOT_TOKEN or DISCORD_APP_ID in .env');
    process.exit(1);
}

const commands = [giveawayCommand.data.toJSON(), linkSteamCommand.data.toJSON(), restrictionCommand.data.toJSON(), linkSteamChannelCommand.data.toJSON(), wipeDatabaseCommand.data.toJSON(), userCommand.data.toJSON()];
const rest = new REST({ version: '10' }).setToken(token);

(async () => {
    try {
        console.log(`Registering ${commands.length} slash command(s)...`)

        await rest.put(Routes.applicationCommands(appId), { body: commands });
        console.log('Registered commands.')
    } catch (error) {
        console.error('Failed to register commmands:', error);
    }
})();