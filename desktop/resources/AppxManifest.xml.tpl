<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">

  <!-- Fill Publisher with your Microsoft Store / SignPath Foundation Subject DN before signing -->
  <Identity
    Name="Curelove.BangumiManager"
    Publisher="{{PUBLISHER_DN}}"
    Version="{{VERSION_QUAD}}"
    ProcessorArchitecture="x64" />

  <Properties>
    <DisplayName>Bangumi Manager</DisplayName>
    <PublisherDisplayName>Curelove</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>

  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>

  <Resources>
    <Resource Language="zh-CN" />
    <Resource Language="en-US" />
  </Resources>

  <Applications>
    <Application Id="BangumiManager" Executable="Bangumi-Manager.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements
        DisplayName="Bangumi Manager"
        Description="Bangumi Manager 番剧典藏管理器（本地 Markdown 档案室，与 Obsidian 双向互通）"
        BackgroundColor="#FFF4F6"
        Square150x150Logo="Assets\Square150x150Logo.png"
        Square44x44Logo="Assets\Square44x44Logo.png">
        <uap:DefaultTile Wide310x150Logo="Assets\Wide310x150Logo.png" Square310x310Logo="Assets\Square310x310Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>

  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
