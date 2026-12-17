import { SlashCommandBuilder, ChatInputCommandInteraction, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, TextChannel, MessageFlags, ThreadChannel, ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { createSteamAuthUrl } from '../../web/steamAuth';

export const data = new SlashCommandBuilder()
    .setName('linksteam')
    .setDescription('Link your Steam account to your Discord account')
    .setDefaultMemberPermissions(PermissionFlagsBits.ViewChannel)

export async function execute(interaction: ChatInputCommandInteraction) {
    const authUrl = createSteamAuthUrl(interaction.user.id);

    await interaction.reply({
        content: `Please link your Steam account first: [Link Steam](${authUrl})`,
        flags: MessageFlags.Ephemeral,
    });
}