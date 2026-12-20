import { SlashCommandBuilder, ChatInputCommandInteraction, ActionRowBuilder, PermissionFlagsBits, ButtonBuilder, ButtonStyle, Client, ContainerBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, MessageFlags } from 'discord.js';

export const data = new SlashCommandBuilder()
    .setName('linksteamchannel')
    .setDescription('Send an embed in the current channel to encourage members to link their Steam account')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)

export async function execute(interaction: ChatInputCommandInteraction, client: Client) {
    let guildName;

    if (interaction.guild) {
        guildName = client.guilds.cache.get(interaction.guild.id);
    }

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId('link_account')
            .setLabel('Link Account')
            .setEmoji('🔗')
            .setStyle(ButtonStyle.Primary)
    );

    const smallSeparator = new SeparatorBuilder({ spacing: SeparatorSpacingSize.Small, divider: true })

    const embed = new ContainerBuilder()
        .setAccentColor(process.env.SERVER_COLOR ? Number(process.env.SERVER_COLOR) : undefined)
        .addTextDisplayComponents(new TextDisplayBuilder({
            content: `# ${process.env.SERVER_EMOJI_STRING} ${guildName} verification`
        }))
        .addSeparatorComponents(smallSeparator)
        .addTextDisplayComponents(new TextDisplayBuilder({
            content: `Welcome! Before participating in giveaways or trading channels, you must verify your Steam account via the button below.\n\n` +
                `Once verified, you will instantly be able to participate in giveaways and access trading channels.`
        }))
        .addSeparatorComponents(smallSeparator)
        .addTextDisplayComponents(new TextDisplayBuilder({
            content: `## ❔ Why is verification required for these channels?\n` +
                `Verification helps protect our members from automated bots and abuse. It takes less than a minute and ensures everyone's safety and fairness.\n\n` +
                `If you run into any issues while verifying, please contact <@${process.env.ADMIN_USER_ID}>.`
        }))
        .addActionRowComponents(row)

    await interaction.reply({
        components: [embed],
        flags: MessageFlags.IsComponentsV2
    });
}