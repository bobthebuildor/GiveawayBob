import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { createSteamAuthUrl } from '../../web/steamAuth';
import { hasRole } from '../..';

export const data = new SlashCommandBuilder()
    .setName('linksteam')
    .setDescription('Link your Steam account to your Discord account')
    .setDefaultMemberPermissions(PermissionFlagsBits.ViewChannel)

export async function execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.guild) {
        await interaction.reply({
            content: `This command is not running in a server. Please try using this command in a server.`,
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    const wantsTrading = await hasRole(interaction.user.id, interaction.guild.id, process.env.UNVERIFIED_TRADING_ROLE_ID!)
    const authUrl = createSteamAuthUrl(interaction.user.id, interaction.guild.id, wantsTrading);

    await interaction.reply({
        content: `Please link your Steam account: [Link Steam](${authUrl})`,
        flags: MessageFlags.Ephemeral,
    });
}