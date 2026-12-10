package com.ceros.services.impl;

import com.adobe.granite.asset.api.Asset;
import com.adobe.granite.asset.api.AssetManager;
import com.adobe.granite.asset.api.Rendition;
import com.ceros.models.cerosflex.CerosManifestV1;
import com.ceros.util.HttpUtils;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.sling.api.resource.ResourceResolver;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.MockedStatic;
import org.mockito.junit.jupiter.MockitoExtension;

import javax.jcr.Session;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class CerosAssetStorageServiceImplTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    @Mock private ResourceResolver resolver;
    @Mock private AssetManager assetManager;

    private CerosAssetStorageServiceImpl service;

    @BeforeEach
    void setUp() throws Exception {
        service = new CerosAssetStorageServiceImpl();
        setField("httpTimeoutMillis", 5000);
        setField("damBasePath", "/content/dam/ceros");
    }

    private void setField(String name, Object value) throws Exception {
        Field f = CerosAssetStorageServiceImpl.class.getDeclaredField(name);
        f.setAccessible(true);
        f.set(service, value);
    }

    // --- uploadAssets tests ---

    @Test
    void uploadAssetsReturnsEmptyMapForNoSlug() throws Exception {
        CerosManifestV1 manifest = MAPPER.readValue("{}", CerosManifestV1.class);
        Map<String, String> result = service.uploadAssets(manifest, resolver);
        assertTrue(result.isEmpty());
    }

    @Test
    void uploadAssetsWithNoAssetsInManifest() throws Exception {
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"my-exp\",\"pageSlug\":\"page-1\"}}", CerosManifestV1.class);
        Map<String, String> result = service.uploadAssets(manifest, resolver);
        assertTrue(result.isEmpty());
        verify(resolver).commit();
    }

    @Test
    void uploadAssetsReturnsEmptyMapWhenAssetManagerUnavailable() throws Exception {
        when(resolver.adaptTo(AssetManager.class)).thenReturn(null);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"my-exp\",\"pageSlug\":\"page-1\"}}", CerosManifestV1.class);
        Map<String, String> result = service.uploadAssets(manifest, resolver);
        assertTrue(result.isEmpty());
    }

    // --- uploadAssetsFromArchive tests ---

    @Test
    void uploadAssetsFromArchiveStoresAndRewritesSsrUrls() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                        + "\"deliveryModes\":{\"ssr\":{"
                        + "\"styles\":[{\"url\":\"assets/styles/reset.css\"}],"
                        + "\"scripts\":[{\"url\":\"assets/scripts/app.js\"}]}}}",
                CerosManifestV1.class);

        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/styles/reset.css", "body{}".getBytes());
        archive.put("assets/scripts/app.js", "x=1".getBytes());

        Map<String, String> urlMap = service.uploadAssetsFromArchive(manifest, archive, resolver);

        assertEquals("/content/dam/ceros/exp/page-1/assets/styles/reset.css",
                urlMap.get("assets/styles/reset.css"));
        assertEquals("/content/dam/ceros/exp/page-1/assets/scripts/app.js",
                urlMap.get("assets/scripts/app.js"));

        // Manifest URLs are rewritten in-place to the DAM copies.
        assertEquals("/content/dam/ceros/exp/page-1/assets/styles/reset.css",
                manifest.getDeliveryMode("ssr").getStyles().get(0).getUrl());
        assertEquals("/content/dam/ceros/exp/page-1/assets/scripts/app.js",
                manifest.getDeliveryMode("ssr").getScripts().get(0).getUrl());
        verify(resolver).commit();
    }

    @Test
    void uploadAssetsFromArchiveLeavesMissingEntriesUnchanged() throws Exception {
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                        + "\"deliveryModes\":{\"ssr\":{"
                        + "\"styles\":[{\"url\":\"assets/styles/missing.css\"}]}}}",
                CerosManifestV1.class);

        Map<String, String> urlMap = service.uploadAssetsFromArchive(manifest, new LinkedHashMap<>(), resolver);

        assertFalse(urlMap.containsKey("assets/styles/missing.css"));
        assertEquals("assets/styles/missing.css",
                manifest.getDeliveryMode("ssr").getStyles().get(0).getUrl());
        verify(assetManager, never()).createAsset(anyString());
    }

    @Test
    void uploadAssetsFromArchiveReturnsEmptyForBlankSlug() throws Exception {
        CerosManifestV1 manifest = MAPPER.readValue("{}", CerosManifestV1.class);
        Map<String, String> urlMap = service.uploadAssetsFromArchive(manifest, new LinkedHashMap<>(), resolver);
        assertTrue(urlMap.isEmpty());
    }

    // --- webfont compilation tests ---

    /**
     * When multiple webfont assets have a CSS URL whose filename does not end with ".css"
     * (e.g. a Google Fonts API URL whose last path segment is "css2"), every font's CSS
     * must be appended to the same "webfonts.css" DAM asset so that a single file
     * contains all @font-face declarations.
     */
    @Test
    void uploadAssetsCompilesMultipleWebfontsIntoSingleWebfontsCss() throws Exception {
        // Tracks the current content of the webfonts.css DAM asset across writes
        AtomicReference<byte[]> webfontsCssState = new AtomicReference<>(new byte[0]);

        Asset genericAsset = mock(Asset.class);
        Asset webfontsCssAsset = mock(Asset.class);
        Rendition webfontsRendition = mock(Rendition.class);

        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);

        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(argThat(p -> p != null && p.endsWith("webfonts.css"))))
                .thenReturn(webfontsCssAsset);
        when(assetManager.createAsset(argThat(p -> p != null && !p.endsWith("webfonts.css"))))
                .thenReturn(genericAsset);
        when(assetManager.getAsset(argThat(p -> p != null && p.endsWith("webfonts.css"))))
                .thenReturn(webfontsCssAsset);

        // Capture each write to webfonts.css so subsequent reads return accumulated content
        doAnswer(inv -> {
            InputStream stream = inv.getArgument(1);
            webfontsCssState.set(stream.readAllBytes());
            return null;
        }).when(webfontsCssAsset).setRendition(eq("original"), any(InputStream.class), any());

        when(webfontsCssAsset.getRendition("original")).thenReturn(webfontsRendition);
        when(webfontsRendition.getStream())
                .thenAnswer(inv -> new ByteArrayInputStream(webfontsCssState.get()));

        String font1Css = "@font-face { font-family: 'Roboto'; src: url(https://cdn.example.com/roboto.woff2); }";
        String font2Css = "@font-face { font-family: 'OpenSans'; src: url(https://cdn.example.com/opensans.woff2); }";

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            // CSS API URLs whose last path segment ("css2") does not end with ".css",
            // which triggers the webfonts.css compilation path in uploadWebfont()
            mockedHttp.when(() -> HttpUtils.fetchString(
                            eq("https://fonts.googleapis.com/css2?family=Roboto"),
                            anyInt(), any(Map.class)))
                    .thenReturn(font1Css);
            mockedHttp.when(() -> HttpUtils.fetchString(
                            eq("https://fonts.googleapis.com/css2?family=OpenSans"),
                            anyInt(), any(Map.class)))
                    .thenReturn(font2Css);
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream(new byte[]{0x77, 0x4f, 0x46, 0x32}));

            CerosManifestV1 manifest = MAPPER.readValue(
                    "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                            + "\"assets\":["
                            + "{\"type\":\"webfont\",\"src\":{\"url\":\"https://fonts.googleapis.com/css2?family=Roboto\"}},"
                            + "{\"type\":\"webfont\",\"src\":{\"url\":\"https://fonts.googleapis.com/css2?family=OpenSans\"}}"
                            + "]}",
                    CerosManifestV1.class);

            Map<String, String> urlMap = service.uploadAssets(manifest, resolver);

            String expectedDamPath = "/content/dam/ceros/exp/page-1/fonts/webfonts.css";
            assertEquals(expectedDamPath, urlMap.get("https://fonts.googleapis.com/css2?family=Roboto"),
                    "first webfont URL must map to webfonts.css");
            assertEquals(expectedDamPath, urlMap.get("https://fonts.googleapis.com/css2?family=OpenSans"),
                    "second webfont URL must map to webfonts.css");

            String finalCss = new String(webfontsCssState.get(), StandardCharsets.UTF_8);
            assertTrue(finalCss.contains("Roboto"),
                    "webfonts.css must contain the Roboto @font-face declaration");
            assertTrue(finalCss.contains("OpenSans"),
                    "webfonts.css must contain the OpenSans @font-face declaration");
        }
    }

    // --- uploaded custom font (inline webfont) tests ---

    private static final String FONT_A =
            "https://media.cdn.ceros.site/__flex/acct/fonts/aaaa-1111.woff2";
    private static final String FONT_B =
            "https://media.cdn.ceros.site/__flex/acct/fonts/bbbb-2222.woff2";

    /** A manifest with one uploaded font whose inline CSS references FONT_A and FONT_B, quoted as Ceros does. */
    private static CerosManifestV1 inlineFontManifest(String fontA, String fontB) throws Exception {
        String css = "@font-face{font-family:\\\"Brand\\\";src:url('" + fontA + "') format('woff2');font-weight:400;}\\n"
                + "@font-face{font-family:\\\"Brand\\\";src:url(\\\"" + fontB + "\\\") format('woff2');font-weight:700;}";
        return MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                        + "\"assets\":[{\"type\":\"webfont\",\"src\":{\"type\":\"inline\",\"content\":\"" + css + "\"}}]}",
                CerosManifestV1.class);
    }

    private static String inlineFontCss(CerosManifestV1 manifest) {
        return manifest.getAssets().get(0).getSrc().getContent();
    }

    /** Where an uploaded font file at this address is stored: under a folder named for a short hash of the address. */
    private static String fontDamPath(String fontUrl) throws Exception {
        String identity = fontUrl.replaceAll("#.*$", "").replaceAll("\\?$", "");
        String base = fontUrl.replaceAll("[?#].*$", "");
        byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                .digest(identity.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (int i = 0; i < 6; i++) {
            hex.append(String.format("%02x", digest[i]));
        }
        return "/content/dam/ceros/exp/page-1/fonts/" + hex + base.substring(base.lastIndexOf('/'));
    }

    @Test
    void uploadAssetsStoresUploadedFontFilesAndRewritesTheInlineCss() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream(new byte[]{1, 2, 3}));

            CerosManifestV1 manifest = inlineFontManifest(FONT_A, FONT_B);

            Map<String, String> urlMap = service.uploadAssets(manifest, resolver);

            String damA = fontDamPath(FONT_A);
            String damB = fontDamPath(FONT_B);
            assertEquals(damA, urlMap.get(FONT_A));
            assertEquals(damB, urlMap.get(FONT_B));

            String css = inlineFontCss(manifest);
            assertTrue(css.contains("url('" + damA + "')"), css);
            assertTrue(css.contains("url(\"" + damB + "\")"), css);
            assertFalse(css.contains("media.cdn.ceros.site"), "stored CSS must not reach the Ceros CDN: " + css);
            assertNull(manifest.getAssets().get(0).getSrc().getUrl());

            verify(asset, times(2)).setRendition(eq("original"), any(InputStream.class),
                    eq(Map.of("jcr:mimeType", "font/woff2")));
            // Uploaded fonts have no stylesheet, so no webfonts.css is written.
            verify(assetManager, never()).createAsset(endsWith("webfonts.css"));
        }
    }

    @Test
    void uploadAssetsKeepsTheCdnUrlOfAnUploadedFontFileThatFailsToDownload() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(eq(FONT_A), anyInt()))
                    .thenThrow(new IOException("boom"));
            mockedHttp.when(() -> HttpUtils.downloadStream(eq(FONT_B), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream(new byte[]{1}));

            CerosManifestV1 manifest = inlineFontManifest(FONT_A, FONT_B);

            service.uploadAssets(manifest, resolver);

            String css = inlineFontCss(manifest);
            assertTrue(css.contains(FONT_A), css);
            assertTrue(css.contains(fontDamPath(FONT_B)), css);
        }
    }

    @Test
    void uploadAssetsStoresUploadedFontFilesWithTheSameNameSeparately() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream(new byte[]{1}));

            String fontX = "https://media.cdn.ceros.site/__flex/acct/fonts/X/font.woff2";
            String fontY = "https://media.cdn.ceros.site/__flex/acct/fonts/Y/font.woff2";
            CerosManifestV1 manifest = inlineFontManifest(fontX, fontY);

            Map<String, String> urlMap = service.uploadAssets(manifest, resolver);

            assertNotEquals(urlMap.get(fontX), urlMap.get(fontY));
            assertTrue(urlMap.get(fontX).endsWith("/font.woff2"), urlMap.get(fontX));
            String css = inlineFontCss(manifest);
            assertTrue(css.contains("url('" + urlMap.get(fontX) + "')"), css);
            assertTrue(css.contains("url(\"" + urlMap.get(fontY) + "\")"), css);
        }
    }

    @Test
    void uploadAssetsStoresUploadedFontFilesThatDifferOnlyByQuerySeparately() throws Exception {
        String fontAaa = "https://fonts.gstatic.com/l/font?kit=AAA";
        String fontBbb = "https://fonts.gstatic.com/l/font?kit=BBB";

        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream(new byte[]{1, 2, 3}));

            CerosManifestV1 manifest = inlineFontManifest(fontAaa, fontBbb);
            Map<String, String> urlMap = service.uploadAssets(manifest, resolver);

            assertNotEquals(urlMap.get(fontAaa), urlMap.get(fontBbb),
                    "different files must not share one DAM path: " + urlMap);
            mockedHttp.verify(() -> HttpUtils.downloadStream(eq(fontAaa), anyInt()));
            mockedHttp.verify(() -> HttpUtils.downloadStream(eq(fontBbb), anyInt()));
        }
    }

    @Test
    void uploadAssetsStoresAPercentEncodedFontFilenameDecoded() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream(new byte[]{1}));

            String encoded = "https://media.cdn.ceros.site/__flex/acct/fonts/My%20Font.woff2";
            CerosManifestV1 manifest = inlineFontManifest(encoded, FONT_B);

            Map<String, String> urlMap = service.uploadAssets(manifest, resolver);

            String damPath = urlMap.get(encoded);
            // A node name with a literal %20 would never be found: Sling decodes the request path.
            assertTrue(damPath.endsWith("/My-Font.woff2"), damPath);
            verify(assetManager).createAsset(damPath);
            assertTrue(inlineFontCss(manifest).contains("url('" + damPath + "')"), inlineFontCss(manifest));
        }
    }

    @Test
    void uploadAssetsRewritesTheIefixFontPairOnce() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream(new byte[]{1}));

            String eot = "https://media.cdn.ceros.site/__flex/acct/fonts/a.eot";
            CerosManifestV1 manifest = inlineFontManifest(eot + "?#iefix", eot);

            service.uploadAssets(manifest, resolver);

            String damPath = fontDamPath(eot);
            String css = inlineFontCss(manifest);
            assertTrue(css.contains("url('" + damPath + "')"), css);
            assertTrue(css.contains("url(\"" + damPath + "\")"), css);
            assertFalse(css.contains("media.cdn.ceros.site"), css);
            // The ?#iefix address is the same file, stored once.
            mockedHttp.verify(() -> HttpUtils.downloadStream(anyString(), anyInt()), times(1));
        }
    }

    @Test
    void uploadAssetsFromArchiveKeepsCdnUrlsOfSameNamedFontsItCannotTellApart() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        String fontX = "https://media.cdn.ceros.site/__flex/acct/fonts/X/font.woff2";
        String fontY = "https://media.cdn.ceros.site/__flex/acct/fonts/Y/font.woff2";
        CerosManifestV1 manifest = inlineFontManifest(fontX, fontY);
        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/fonts/X/font.woff2", new byte[]{1});

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        String css = inlineFontCss(manifest);
        assertTrue(css.contains("url('" + fontX + "')"), css);
        assertTrue(css.contains("url(\"" + fontY + "\")"), css);
    }

    @Test
    void uploadAssetsFromArchiveKeepsCdnUrlsOfSameNamedFontsFromSeparateUploads() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        String fontX = "https://media.cdn.ceros.site/__flex/acct/fonts/X/font.woff2";
        String fontY = "https://media.cdn.ceros.site/__flex/acct/fonts/Y/font.woff2";
        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},\"assets\":["
                        + "{\"type\":\"webfont\",\"src\":{\"type\":\"inline\",\"content\":"
                        + "\"@font-face{font-family:X;src:url('" + fontX + "')}\"}},"
                        + "{\"type\":\"webfont\",\"src\":{\"type\":\"inline\",\"content\":"
                        + "\"@font-face{font-family:Y;src:url('" + fontY + "')}\"}}]}",
                CerosManifestV1.class);
        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/fonts/X/font.woff2", new byte[]{1});

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        String cssX = manifest.getAssets().get(0).getSrc().getContent();
        String cssY = manifest.getAssets().get(1).getSrc().getContent();
        assertTrue(cssX.contains("url('" + fontX + "')"), cssX);
        assertTrue(cssY.contains("url('" + fontY + "')"), cssY);
    }

    @Test
    void uploadAssetsFromArchiveMatchesTheCdnIefixFontPairToOneBundledFile() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        String eot = "https://media.cdn.ceros.site/__flex/acct/fonts/a.eot";
        CerosManifestV1 manifest = inlineFontManifest(eot + "?#iefix", eot);
        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/fonts/a.eot", new byte[]{1});

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        String css = inlineFontCss(manifest);
        assertFalse(css.contains("media.cdn.ceros.site"), css);
        assertTrue(css.contains("url('/content/dam/ceros/exp/page-1/assets/fonts/a.eot')"), css);
    }

    @Test
    void uploadAssetsFromArchiveRewritesEachFontUrlOnce() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        CerosManifestV1 manifest = inlineFontManifest("assets/fonts/a.eot?#iefix", "./assets/fonts/a.eot");
        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/fonts/a.eot", new byte[]{1});

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        String damPath = "/content/dam/ceros/exp/page-1/assets/fonts/a.eot";
        String css = inlineFontCss(manifest);
        assertTrue(css.contains("url('" + damPath + "')"), css);
        assertTrue(css.contains("url(\"" + damPath + "\")"), css);
        assertFalse(css.contains("page-1//content"), css);
    }

    @Test
    void uploadAssetsLeavesDataUriAndRelativeFontSourcesAlone() throws Exception {
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            CerosManifestV1 manifest = inlineFontManifest("data:font/woff2;base64,AAAA", "fonts/local.woff2");
            String before = inlineFontCss(manifest);

            service.uploadAssets(manifest, resolver);

            assertEquals(before, inlineFontCss(manifest));
            mockedHttp.verify(() -> HttpUtils.downloadStream(anyString(), anyInt()), never());
            verify(assetManager, never()).createAsset(anyString());
        }
    }

    @Test
    void uploadAssetsFromArchiveRepointsRelativeUploadedFontFilesAtTheArchiveCopies() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        CerosManifestV1 manifest = inlineFontManifest("./assets/fonts/aaaa-1111.woff2", "assets/fonts/bbbb-2222.woff2");
        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/fonts/aaaa-1111.woff2", new byte[]{1});
        archive.put("assets/fonts/bbbb-2222.woff2", new byte[]{2});

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        String css = inlineFontCss(manifest);
        assertTrue(css.contains("url('/content/dam/ceros/exp/page-1/assets/fonts/aaaa-1111.woff2')"), css);
        assertTrue(css.contains("url(\"/content/dam/ceros/exp/page-1/assets/fonts/bbbb-2222.woff2\")"), css);
        // The assets/ catch-all must not import the same files a second time.
        verify(assetManager, times(1)).createAsset("/content/dam/ceros/exp/page-1/assets/fonts/aaaa-1111.woff2");
        verify(assetManager, times(1)).createAsset("/content/dam/ceros/exp/page-1/assets/fonts/bbbb-2222.woff2");
    }

    @Test
    void uploadAssetsFromArchiveMatchesCdnFontUrlsToBundledFilesByName() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        // FONT_A is bundled, FONT_B is not.
        CerosManifestV1 manifest = inlineFontManifest(FONT_A, FONT_B);
        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/fonts/aaaa-1111.woff2", new byte[]{1});

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        String css = inlineFontCss(manifest);
        assertTrue(css.contains("url('/content/dam/ceros/exp/page-1/assets/fonts/aaaa-1111.woff2')"), css);
        assertTrue(css.contains(FONT_B), "an unbundled file keeps its CDN URL: " + css);
        verify(assetManager, times(1)).createAsset("/content/dam/ceros/exp/page-1/assets/fonts/aaaa-1111.woff2");
    }

    // --- import map tests ---

    private static final String IMPORT_MAP_MANIFEST =
            "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                    + "\"importMap\":{"
                    + "  \"imports\":{"
                    + "    \"@ceros/flex-experience-sdk\":\"https://assets.ceros.site/js/flex-experience-sdk.js\","
                    + "    \"@ceros/flex-runtime/hls\":\"https://assets.ceros.site/js/runtime/hls.js\"},"
                    + "  \"integrity\":{"
                    + "    \"https://assets.ceros.site/js/flex-experience-sdk.js\":\"sha384-sdk\","
                    + "    \"https://assets.ceros.site/js/runtime/hls.js\":\"sha384-hls\"}}}";

    @Test
    void uploadAssetsRepointsImportMapAtTheDamCopies() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream("export {}".getBytes(StandardCharsets.UTF_8)));

            CerosManifestV1 manifest = MAPPER.readValue(IMPORT_MAP_MANIFEST, CerosManifestV1.class);

            Map<String, String> urlMap = service.uploadAssets(manifest, resolver);

            // A stored page must reach DAM for the SDK, not the Ceros CDN.
            assertEquals("/content/dam/ceros/exp/page-1/modules/flex-experience-sdk.js",
                    urlMap.get("https://assets.ceros.site/js/flex-experience-sdk.js"));
            assertEquals("/content/dam/ceros/exp/page-1/modules/hls.js",
                    urlMap.get("https://assets.ceros.site/js/runtime/hls.js"));

            var imports = manifest.getImportMap().get("imports");
            assertEquals("/content/dam/ceros/exp/page-1/modules/flex-experience-sdk.js",
                    imports.get("@ceros/flex-experience-sdk").asText());
            assertEquals("/content/dam/ceros/exp/page-1/modules/hls.js",
                    imports.get("@ceros/flex-runtime/hls").asText());
        }
    }

    @Test
    void uploadAssetsReKeysImportMapIntegrityToTheDamPath() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        // SRI is keyed by resolved URL. The bytes are unchanged so the hash
        // still holds, but leaving the CDN key would silently drop integrity.
        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(anyString(), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream("export {}".getBytes(StandardCharsets.UTF_8)));

            CerosManifestV1 manifest = MAPPER.readValue(IMPORT_MAP_MANIFEST, CerosManifestV1.class);

            service.uploadAssets(manifest, resolver);

            var integrity = manifest.getImportMap().get("integrity");
            assertEquals("sha384-sdk",
                    integrity.get("/content/dam/ceros/exp/page-1/modules/flex-experience-sdk.js").asText());
            assertFalse(integrity.has("https://assets.ceros.site/js/flex-experience-sdk.js"),
                    "stale CDN-keyed integrity entry must not survive the rewrite");
        }
    }

    @Test
    void uploadAssetsLeavesImportMapEntryAloneWhenTheDownloadFails() throws Exception {
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        // Better to keep fetching that one module from the CDN than to point
        // the map at a DAM path holding nothing.
        try (MockedStatic<HttpUtils> mockedHttp = mockStatic(HttpUtils.class)) {
            mockedHttp.when(() -> HttpUtils.downloadStream(
                            eq("https://assets.ceros.site/js/flex-experience-sdk.js"), anyInt()))
                    .thenThrow(new IOException("boom"));
            mockedHttp.when(() -> HttpUtils.downloadStream(
                            eq("https://assets.ceros.site/js/runtime/hls.js"), anyInt()))
                    .thenAnswer(inv -> new ByteArrayInputStream("export {}".getBytes(StandardCharsets.UTF_8)));

            CerosManifestV1 manifest = MAPPER.readValue(IMPORT_MAP_MANIFEST, CerosManifestV1.class);

            service.uploadAssets(manifest, resolver);

            var importMap = manifest.getImportMap();
            assertEquals("https://assets.ceros.site/js/flex-experience-sdk.js",
                    importMap.get("imports").get("@ceros/flex-experience-sdk").asText());
            assertEquals("sha384-sdk",
                    importMap.get("integrity").get("https://assets.ceros.site/js/flex-experience-sdk.js").asText());
            // The entry that did upload is still repointed.
            assertEquals("/content/dam/ceros/exp/page-1/modules/hls.js",
                    importMap.get("imports").get("@ceros/flex-runtime/hls").asText());
        }
    }

    @Test
    void uploadAssetsHandlesAManifestWithNoImportMap() throws Exception {
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"}}", CerosManifestV1.class);

        assertTrue(service.uploadAssets(manifest, resolver).isEmpty());
        assertNull(manifest.getImportMap());
    }

    // --- import map tests: HTML Import (archive) ---

    @Test
    void uploadAssetsFromArchiveRepointsImportMapAtTheArchiveCopy() throws Exception {
        // An exported bundle addresses the SDK relatively. Left alone, "./assets/..."
        // would resolve against the AEM page's own URL rather than the DAM.
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                        + "\"importMap\":{\"imports\":{"
                        + "  \"@ceros/flex-experience-sdk\":\"./assets/scripts/flex-experience-sdk.js\"}}}",
                CerosManifestV1.class);

        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/scripts/flex-experience-sdk.js", "export {}".getBytes());

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        assertEquals("/content/dam/ceros/exp/page-1/assets/scripts/flex-experience-sdk.js",
                manifest.getImportMap().get("imports").get("@ceros/flex-experience-sdk").asText());
    }

    @Test
    void uploadAssetsFromArchiveImportsTheSdkModuleExactlyOnce() throws Exception {
        // The map's "./"-prefixed address is normalised to the archive key, so
        // the assets/ catch-all does not import the same file a second time.
        Asset asset = mock(Asset.class);
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);
        lenient().when(resolver.adaptTo(Session.class)).thenReturn(null);
        when(assetManager.assetExists(anyString())).thenReturn(false);
        when(assetManager.createAsset(anyString())).thenReturn(asset);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                        + "\"importMap\":{\"imports\":{"
                        + "  \"@ceros/flex-experience-sdk\":\"./assets/scripts/flex-experience-sdk.js\"}}}",
                CerosManifestV1.class);

        Map<String, byte[]> archive = new LinkedHashMap<>();
        archive.put("assets/scripts/flex-experience-sdk.js", "export {}".getBytes());

        service.uploadAssetsFromArchive(manifest, archive, resolver);

        verify(assetManager, times(1))
                .createAsset("/content/dam/ceros/exp/page-1/assets/scripts/flex-experience-sdk.js");
    }

    @Test
    void uploadAssetsFromArchiveLeavesAnAbsoluteImportMapAddressAlone() throws Exception {
        // What the export leaves behind when its own download failed: nothing in
        // the archive matches, so there is nothing to repoint it at.
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                        + "\"importMap\":{\"imports\":{"
                        + "  \"@ceros/flex-experience-sdk\":\"https://assets.ceros.site/js/flex-experience-sdk.js\"}}}",
                CerosManifestV1.class);

        service.uploadAssetsFromArchive(manifest, new LinkedHashMap<>(), resolver);

        assertEquals("https://assets.ceros.site/js/flex-experience-sdk.js",
                manifest.getImportMap().get("imports").get("@ceros/flex-experience-sdk").asText());
        verify(assetManager, never()).createAsset(anyString());
    }

    @Test
    void uploadAssetsFromArchiveLeavesImportMapEntryAloneWhenTheArchiveLacksTheModule() throws Exception {
        when(resolver.adaptTo(AssetManager.class)).thenReturn(assetManager);

        CerosManifestV1 manifest = MAPPER.readValue(
                "{\"experience\":{\"slug\":\"exp\",\"pageSlug\":\"page-1\"},"
                        + "\"importMap\":{\"imports\":{"
                        + "  \"@ceros/flex-experience-sdk\":\"./assets/scripts/flex-experience-sdk.js\"}}}",
                CerosManifestV1.class);

        service.uploadAssetsFromArchive(manifest, new LinkedHashMap<>(), resolver);

        assertEquals("./assets/scripts/flex-experience-sdk.js",
                manifest.getImportMap().get("imports").get("@ceros/flex-experience-sdk").asText());
    }
}
