package com.ceros.delivery;

import com.ceros.models.cerosflex.CerosManifestV1;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

import java.io.IOException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ManifestRendererTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private DeliveryResult render(String manifestJson) throws IOException {
        CerosManifestV1 manifest = MAPPER.readValue(manifestJson, CerosManifestV1.class);
        DeliveryResult.Builder b = DeliveryResult.builder();
        ManifestRenderer.renderInto(b, manifest);
        return b.build();
    }

    @Test
    void inlineStyleAssetIsEmittedAsInlineStyle() throws Exception {
        // The brand-kit ships as a type="style" asset with inline CSS content.
        String json = "{"
                + "\"assets\":["
                + "  {\"type\":\"style\",\"src\":{\"type\":\"inline\","
                + "     \"content\":\":root{--color-brand-primary:#f6f6f6}\",\"mimeType\":\"text/css\"}}"
                + "],"
                + "\"deliveryModes\":{\"ssr\":{\"styles\":[{\"url\":\"https://assets.cdn.ceros.site/components.css\"}]}}"
                + "}";
        DeliveryResult result = render(json);

        assertEquals(1, result.getInlineStyles().size());
        assertTrue(result.getInlineStyles().get(0).contains("--color-brand-primary"));
        // The external SSR stylesheet is still a link, not inlined.
        assertTrue(result.getCssLinks().stream().anyMatch(c -> "https://assets.cdn.ceros.site/components.css".equals(c.getUrl())));
        assertTrue(result.isHasContent());
    }

    @Test
    void externalStyleAssetBecomesStylesheetLink() throws Exception {
        // A type="style" asset with a URL (rather than inline content) links out.
        String json = "{"
                + "\"assets\":["
                + "  {\"type\":\"style\",\"src\":{\"type\":\"external\","
                + "     \"url\":\"https://assets.cdn.ceros.site/theme.css\"}}"
                + "],"
                + "\"deliveryModes\":{\"ssr\":{\"styles\":[]}}"
                + "}";
        DeliveryResult result = render(json);

        assertTrue(result.getInlineStyles().isEmpty());
        assertTrue(result.getCssLinks().stream().anyMatch(c -> "https://assets.cdn.ceros.site/theme.css".equals(c.getUrl())));
    }

    @Test
    void webfontsPrecedeSsrStylesAndNoStyleAssetMeansNoInlineStyles() throws Exception {
        String json = "{"
                + "\"assets\":["
                + "  {\"type\":\"webfont\",\"src\":{\"type\":\"external\",\"url\":\"https://fonts.example/f.css\"}}"
                + "],"
                + "\"deliveryModes\":{\"ssr\":{\"styles\":[{\"url\":\"https://assets.cdn.ceros.site/components.css\"}]}}"
                + "}";
        DeliveryResult result = render(json);

        assertTrue(result.getInlineStyles().isEmpty());
        // Web font is prepended before the SSR stylesheet.
        assertEquals("https://fonts.example/f.css", result.getCssLinks().get(0).getUrl());
        assertEquals("https://assets.cdn.ceros.site/components.css", result.getCssLinks().get(1).getUrl());
    }

    private static final String INLINE_FONT_FACE =
            "@font-face{font-family:\\\"Adobe Clean\\\";src:url(https://media.cdn.ceros.site/f.woff2) format(\\\"woff2\\\")}";

    @Test
    void inlineWebfontAssetIsEmittedAsInlineStyleAheadOfTheBrandKit() throws Exception {
        // Uploaded custom fonts ship as an inline webfont with no url (SPA-8329).
        String json = "{"
                + "\"assets\":["
                + "  {\"type\":\"style\",\"src\":{\"type\":\"inline\",\"content\":\"p{font-family:'Adobe Clean'}\"}},"
                + "  {\"type\":\"webfont\",\"src\":{\"type\":\"inline\",\"content\":\"" + INLINE_FONT_FACE + "\"}}"
                + "],"
                + "\"deliveryModes\":{\"ssr\":{\"styles\":[]}}"
                + "}";
        DeliveryResult result = render(json);

        assertEquals(2, result.getInlineStyles().size());
        assertTrue(result.getInlineStyles().get(0).startsWith("@font-face"));
        assertTrue(result.getInlineStyles().get(0).contains("Adobe Clean"));
        assertEquals("p{font-family:'Adobe Clean'}", result.getInlineStyles().get(1));
        assertTrue(result.getCssLinks().isEmpty());
    }

    @Test
    void externalAndInlineWebfontsBothReachThePage() throws Exception {
        String json = "{"
                + "\"assets\":["
                + "  {\"type\":\"webfont\",\"src\":{\"type\":\"external\",\"url\":\"https://fonts.example/figtree.css\"}},"
                + "  {\"type\":\"webfont\",\"src\":{\"type\":\"inline\",\"content\":\"" + INLINE_FONT_FACE + "\"}}"
                + "],"
                + "\"deliveryModes\":{\"ssr\":{\"styles\":[{\"url\":\"https://assets.cdn.ceros.site/components.css\"}]}}"
                + "}";
        DeliveryResult result = render(json);

        assertEquals("https://fonts.example/figtree.css", result.getCssLinks().get(0).getUrl());
        assertEquals("https://assets.cdn.ceros.site/components.css", result.getCssLinks().get(1).getUrl());
        assertEquals(1, result.getInlineStyles().size());
        assertTrue(result.getInlineStyles().get(0).contains("Adobe Clean"));
    }

    @Test
    void inlineCssCannotCloseItsStyleElement() throws Exception {
        // A font family or brand kit rule containing </style> must not end the
        // <style> block early and let the rest parse as HTML.
        String json = "{"
                + "\"assets\":["
                + "  {\"type\":\"webfont\",\"src\":{\"type\":\"inline\",\"content\":"
                + "     \"@font-face{font-family:\\\"x</style><script>alert(1)</script>\\\"}\"}},"
                + "  {\"type\":\"style\",\"src\":{\"type\":\"inline\",\"content\":\"p{color:red}</STYLE ><img src=x>\"}}"
                + "],"
                + "\"deliveryModes\":{\"ssr\":{\"styles\":[]}}"
                + "}";
        DeliveryResult result = render(json);

        assertEquals("@font-face{font-family:\"x<\\/style><script>alert(1)</script>\"}",
                result.getInlineStyles().get(0));
        assertEquals("p{color:red}<\\/STYLE ><img src=x>", result.getInlineStyles().get(1));
        for (String css : result.getInlineStyles()) {
            assertFalse(css.toLowerCase().contains("</style"));
        }
    }

    @Test
    void emptyInlineWebfontContentIsIgnored() throws Exception {
        String json = "{"
                + "\"assets\":["
                + "  {\"type\":\"webfont\",\"src\":{\"type\":\"inline\",\"content\":\"\"}},"
                + "  {\"type\":\"webfont\",\"src\":{\"type\":\"inline\"}}"
                + "],"
                + "\"deliveryModes\":{\"ssr\":{\"styles\":[]}}"
                + "}";
        DeliveryResult result = render(json);

        assertTrue(result.getInlineStyles().isEmpty());
        assertTrue(result.getCssLinks().isEmpty());
    }

    @Test
    void customBodyHtmlIsLiftedFromDisplayMetadata() throws Exception {
        String json = "{"
                + "\"assets\":[{\"type\":\"html-body\",\"src\":{\"type\":\"inline\",\"content\":\"<p>x</p>\"}}],"
                + "\"displayMetadata\":{\"mode\":\"scale\","
                + "  \"customBodyHtml\":\"<script>window.sdkBoot=1</script>\"}"
                + "}";
        DeliveryResult result = render(json);

        assertEquals("<script>window.sdkBoot=1</script>", result.getCustomBodyHtml());
    }

    @Test
    void missingDisplayMetadataLeavesCustomBodyHtmlNull() throws Exception {
        String json = "{"
                + "\"assets\":[{\"type\":\"html-body\",\"src\":{\"type\":\"inline\",\"content\":\"<p>x</p>\"}}]"
                + "}";
        assertNull(render(json).getCustomBodyHtml());
    }

    @Test
    void customBodyHtmlAloneDoesNotMakeTheResultRenderable() throws Exception {
        // An experience with no body and no SSR mode is still not renderable,
        // even when it carries custom HTML.
        String json = "{\"displayMetadata\":{\"customBodyHtml\":\"<script>x</script>\"}}";
        DeliveryResult result = render(json);

        assertEquals("<script>x</script>", result.getCustomBodyHtml());
        assertFalse(result.isHasContent());
    }

    private static final String SDK_SCRIPT =
            "<script type=\\\"module\\\">import { connect } from '@ceros/flex-experience-sdk'</script>";

    private static final String IMPORT_MAP = "\"importMap\":{"
            + "  \"imports\":{"
            + "    \"@ceros/flex-experience-sdk\":\"https://assets.ceros.site/js/flex-experience-sdk.js\","
            + "    \"@ceros/flex-runtime/hls\":\"https://assets.ceros.site/js/runtime/hls.js\"},"
            + "  \"integrity\":{"
            + "    \"https://assets.ceros.site/js/flex-experience-sdk.js\":\"sha384-abc\"}}";

    @Test
    void importMapIsEmittedVerbatimIncludingIntegrity() throws Exception {
        String json = "{"
                + "\"displayMetadata\":{\"customBodyHtml\":\"" + SDK_SCRIPT + "\"},"
                + IMPORT_MAP
                + "}";
        String emitted = render(json).getImportMapJson();

        // Verbatim: the SRI section rides along, so the module keeps its
        // integrity guarantee rather than being rebuilt without one.
        assertTrue(emitted.contains("\"sha384-abc\""));
        assertTrue(emitted.contains(
                "\"@ceros/flex-experience-sdk\":\"https://assets.ceros.site/js/flex-experience-sdk.js\""));
        // Every entry is carried, not just the SDK's.
        assertTrue(emitted.contains("\"@ceros/flex-runtime/hls\""));
    }

    @Test
    void importMapIsEmittedEvenWhenTheCustomHtmlImportsNothingFromIt() throws Exception {
        // The experience's own modules resolve through the same map, so it is
        // emitted whether or not the injected HTML names one of its specifiers.
        String json = "{"
                + "\"displayMetadata\":{\"customBodyHtml\":\"<script>track()</script>\"},"
                + IMPORT_MAP
                + "}";
        assertNotNull(render(json).getImportMapJson());
    }

    @Test
    void noImportMapWhenTheManifestHasNone() throws Exception {
        // Experiences published before Ceros added the field.
        String json = "{\"displayMetadata\":{\"customBodyHtml\":\"" + SDK_SCRIPT + "\"}}";
        assertNull(render(json).getImportMapJson());
    }

    @Test
    void importMapIsEmittedWhenTheExperienceHasNoCustomBodyHtml() throws Exception {
        assertNotNull(render("{" + IMPORT_MAP + "}").getImportMapJson());
    }

    @Test
    void noImportMapWhenTheMapDeclaresNoImports() throws Exception {
        // An "integrity"-only map resolves nothing, and a document may hold
        // only one import map — leave the host page's own free.
        String json = "{\"importMap\":{\"imports\":{},"
                + "\"integrity\":{\"https://x.test/a.js\":\"sha384-abc\"}}}";
        assertNull(render(json).getImportMapJson());
    }

    @Test
    void angleBracketsInTheImportMapAreEscaped() throws Exception {
        // A "</script>" reaching the inline script element verbatim would end
        // it early; \u003c is valid JSON that parses back to "<".
        String json = "{"
                + "\"displayMetadata\":{\"customBodyHtml\":\"" + SDK_SCRIPT + "\"},"
                + "\"importMap\":{\"imports\":{"
                + "  \"@ceros/flex-experience-sdk\":\"https://x.test/</script><b>.js\"}}"
                + "}";
        String emitted = render(json).getImportMapJson();

        assertFalse(emitted.contains("</script>"));
        assertTrue(emitted.contains("\\u003c/script"));
    }
}
